import { Download, Maximize2 } from 'lucide-react'

const architectureImage = '/showcase-media/embodiedsplat-se-dgs-architecture.png'

export function SeDgsArchitectureDiagram() {
  return (
    <figure
      aria-labelledby="se-dgs-architecture-title"
      className="overflow-hidden rounded-3xl border border-[var(--sh-line-2)] bg-[var(--sh-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4 sm:px-7">
        <div>
          <h3 id="se-dgs-architecture-title" className="font-semibold text-[var(--sh-ink)]">
            图 1 · EmbodiedSplat 方法示意
          </h3>
          <p className="mt-1 text-sm text-[var(--sh-sub)] lg:hidden">可横向滑动查看整图。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={architectureImage}
            target="_blank"
            rel="noreferrer"
            className="at-btn inline-flex min-h-10 items-center gap-1.5"
          >
            <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" /> 查看原图
          </a>
          <a
            href={architectureImage}
            download="EmbodiedSplat-SE-DGS-v1.5-Architecture.png"
            className="at-btn inline-flex min-h-10 items-center gap-1.5"
          >
            <Download aria-hidden="true" className="h-3.5 w-3.5" /> 下载 PNG
          </a>
        </div>
      </div>

      <div
        role="region"
        aria-label="可横向滚动的架构图"
        tabIndex={0}
        className="overflow-x-auto border-y border-[var(--sh-line)] bg-white px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 sm:px-7"
      >
        <img
          src={architectureImage}
          width={1881}
          height={836}
          loading="lazy"
          decoding="async"
          alt="多视角照片、相机位姿和深度先验进入 SE-Gate，证实与未证实像素分别提供度量与序数监督，冲突像素屏蔽两项先验监督。边缘法线独立约束三维高斯优化。下方展示仿真选视。"
          className="mx-auto block h-auto w-full min-w-[860px] max-w-[1600px]"
        />
      </div>

      <figcaption className="px-5 py-4 text-sm leading-relaxed text-[var(--sh-sub)] sm:px-7">
        <dl className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          <div>
            <dt className="font-semibold text-[var(--sh-ink)]">a · 多视角观测与先验</dt>
            <dd>COLMAP 提供相机位姿，深度先验可来自冻结的 DA3-BASE 或本地 StereoSGBM。</dd>
          </div>
          <div>
            <dt className="font-semibold text-[var(--sh-ink)]">b · B1 多视证据分流</dt>
            <dd>证实像素约束深度，未证实像素参与序数监督，冲突像素屏蔽这两类先验约束。基础证实率偏低时启用可见性归一化。</dd>
          </div>
          <div>
            <dt className="font-semibold text-[var(--sh-ink)]">c · B2 与 DMOS 联合优化</dt>
            <dd>B2 在训练后段下调颜色已对齐、深度仍有分歧的位置的度量权重。边缘法线项使用渲染深度与参考 RGB，高斯场景可导出为 SOG。</dd>
          </div>
          <div>
            <dt className="font-semibold text-[var(--sh-ink)]">d · Embodied-NBV 仿真选视</dt>
            <dd>在已知仿真几何中，依据覆盖、共视和载体运动代价选择下一视角。</dd>
          </div>
        </dl>
      </figcaption>
    </figure>
  )
}
