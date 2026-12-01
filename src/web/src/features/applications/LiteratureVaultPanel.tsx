import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  CircleAlert,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Search,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApplicationPapers } from '../../services/api/hooks'
import './literature-vault.css'

interface LiteratureVaultPanelProps {
  highlightPaperId?: string | null
}

const TAG_LABELS: Record<string, string> = {
  mobile_rover: '移动机器人',
  core_vision: '深度与高斯建图',
  pose_camera: '相机位姿',
  active_nbv: '主动视角规划',
  real_world: '原文含实景实验',
  robotic_arm: '机械臂与仿真',
}

const PIPELINE_STAGES = [
  { id: '01 主动规划 NBV', step: 'STAGE 01', short: '主动规划 NBV', desc: '小车停位与机械臂视点信息增益选点' },
  { id: '02 相机位姿 SfM', step: 'STAGE 02', short: '相机位姿 SfM', desc: '单目特征配准、在线追踪与子图回环' },
  { id: '03 点云几何 DA3', step: 'STAGE 03', short: '点云几何 DA3', desc: '多视角深度先验与保边 Sim3 几何净化' },
  { id: '04 高斯重建 3DGS', step: 'STAGE 04', short: '高斯重建 3DGS', desc: '深度法向约束、抗锯齿与表面高斯优化' },
  { id: '05 轻量化与导航', step: 'STAGE 05', short: '轻量化与导航', desc: 'SOG 极限压缩秒开漫游与安全走廊导航' },
]

export function LiteratureVaultPanel({ highlightPaperId }: LiteratureVaultPanelProps) {
  const [category, setCategory] = useState('')
  const [stageFilter, setStageFilter] = useState('')
  const [carrierTag, setCarrierTag] = useState('')
  const [keyword, setKeyword] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [focusedPaperId, setFocusedPaperId] = useState<string | null>(highlightPaperId ?? null)
  const highlighted = useRef<HTMLElement>(null)
  const didFocus = useRef(false)
  const query = useApplicationPapers()
  const papers = query.data?.items
  const needle = keyword.trim().toLocaleLowerCase()
  const results = papers?.filter((paper) => (
    (!category || paper.category === category)
    && (!stageFilter || paper.pipeline_stage === stageFilter)
    && (!carrierTag || paper.carrier_tags.includes(carrierTag))
    && (!needle || [
      paper.title,
      paper.short_name,
      paper.venue,
      paper.authors,
      paper.arxiv_id,
      paper.core_method,
      paper.pipeline_stage ?? '',
    ].some((value) => value.toLocaleLowerCase().includes(needle)))
  ))

  useEffect(() => {
    const target = highlighted.current
    if (!target || didFocus.current) return
    didFocus.current = true
    target.focus({ preventScroll: true })
    target.scrollIntoView?.({ block: 'start' })
  }, [papers, highlightPaperId])

  const clearFilters = () => {
    setCategory('')
    setStageFilter('')
    setCarrierTag('')
    setKeyword('')
  }

  const copyCitation = async (paperId: string, citation: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(citation)
      }
      setCopiedId(paperId)
      toast.success('已复制国标参考引文，可直接粘贴至设计方案或答辩 PPT')
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === paperId ? null : cur))
      }, 2200)
    } catch {
      toast.error('剪贴板写入失败，请手动复制')
    }
  }

  const jumpToPaper = (paperId: string, stageId: string) => {
    setStageFilter(stageId)
    setCategory('')
    setCarrierTag('')
    setKeyword('')
    setFocusedPaperId(paperId)
    window.setTimeout(() => {
      const el = document.getElementById('paper-' + paperId)
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    }, 60)
  }

  return (
    <section className="ap-research" aria-labelledby="ap-research-title">
      <div className="ap-section-heading">
        <div>
          <h2 id="ap-research-title">从论文到工程方案</h2>
          <p>五段技术演进图谱联动 {papers?.length ?? 23} 篇顶会原文、PDF 全文、官方开源仓库及一键国标引用。</p>
        </div>
        {papers && (
          <span className="ap-section-count" aria-live="polite">
            {results?.length} / {papers.length} 篇
          </span>
        )}
      </div>

      {papers ? (
        <>
          {/* Visual 5-Stage Technical Lineage Graph */}
          <div className="ap-lineage-shell" aria-label="五段技术链路论文演进图谱">
            <div className="ap-lineage-head">
              <div>
                <strong>五段闭环技术论文图谱（点击链路节点筛选 / 点击论文气泡直达）</strong>
                <span>将全部公开文献按「主动采集 → 位姿注册 → 点云几何 → 高斯重建 → 轻量化交付」树形映射至本平台模块</span>
              </div>
              {stageFilter && (
                <button
                  type="button"
                  className="ap-btn-ghost py-1 px-2.5 text-xs"
                  onClick={() => setStageFilter('')}
                >
                  显示全部链路 ({papers.length})
                </button>
              )}
            </div>

            <div className="ap-lineage-grid" role="group" aria-label="按五段技术链路筛选">
              {PIPELINE_STAGES.map((stage, idx) => {
                const stagePapers = papers.filter((p) => p.pipeline_stage === stage.id)
                const isActive = stageFilter === stage.id
                return (
                  <div
                    key={stage.id}
                    className={'ap-lineage-node' + (isActive ? ' is-active' : '')}
                  >
                    {idx < PIPELINE_STAGES.length - 1 && (
                      <span className="ap-lineage-arrow" aria-hidden="true">→</span>
                    )}
                    <button
                      type="button"
                      className="ap-lineage-node__trigger"
                      aria-pressed={isActive}
                      onClick={() => setStageFilter((cur) => (cur === stage.id ? '' : stage.id))}
                    >
                      <div className="ap-lineage-node__top">
                        <span>{stage.step}</span>
                        <b>{stagePapers.length} 篇</b>
                      </div>
                      <strong>{stage.short}</strong>
                      <p>{stage.desc}</p>
                    </button>
                    <div className="ap-lineage-node__chips">
                      {stagePapers.slice(0, 4).map((p) => (
                        <button
                          key={p.paper_id}
                          type="button"
                          className={'ap-lineage-paper-chip' + (focusedPaperId === p.paper_id ? ' is-selected' : '')}
                          onClick={() => jumpToPaper(p.paper_id, stage.id)}
                          title={`${p.title} (${p.venue})`}
                        >
                          {p.short_name}
                        </button>
                      ))}
                      {stagePapers.length > 4 && (
                        <button
                          type="button"
                          className="ap-lineage-paper-chip"
                          onClick={() => setStageFilter(stage.id)}
                        >
                          +{stagePapers.length - 4} 更多
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="ap-research__controls">
            <div className="ap-research__categories" role="group" aria-label="文献方向">
              <button
                type="button"
                className={category ? 'ap-pill' : 'ap-pill is-active'}
                aria-pressed={!category}
                onClick={() => setCategory('')}
              >
                全部文献
              </button>
              {query.data?.categories.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  className={'ap-pill' + (category === id ? ' is-active' : '')}
                  aria-pressed={category === id}
                  onClick={() => setCategory(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="ap-research__fields">
              <label className="ap-research__search">
                <Search size={17} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="检索论文关键词"
                  className="ap-input"
                  placeholder="搜索 DA3 / VGGT / 作者 / 会议"
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                />
              </label>
              <label className="ap-domain-select">
                <select
                  aria-label="按研究主题筛选"
                  className="ap-input"
                  value={carrierTag}
                  onChange={(event) => setCarrierTag(event.target.value)}
                >
                  <option value="">全部研究主题</option>
                  {Object.entries(TAG_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>{label}</option>
                  ))}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </label>
            </div>
          </div>

          {results?.length ? (
            <div className="ap-research__papers">
              {results.map((paper) => {
                const isHighlighted = highlightPaperId === paper.paper_id || focusedPaperId === paper.paper_id
                const showCodeLink = Boolean(paper.code_url && paper.code_url !== paper.paper_url)
                const citation =
                  paper.citation_gb ||
                  `${paper.authors}. ${paper.title}[C/OL]. ${paper.venue}, ${paper.year}. ${paper.paper_url}`
                const copied = copiedId === paper.paper_id

                return (
                  <article
                    key={paper.paper_id}
                    id={'paper-' + paper.paper_id}
                    className={'ap-card ap-research__paper' + (isHighlighted ? ' ap-card--selected' : '')}
                    ref={isHighlighted ? highlighted : undefined}
                    tabIndex={isHighlighted ? -1 : undefined}
                    aria-labelledby={'paper-title-' + paper.paper_id}
                  >
                    <div className="ap-research__paper-meta">
                      <div className="ap-research__meta-left">
                        {paper.pipeline_stage && (
                          <span className="ap-research__stage-tag">{paper.pipeline_stage}</span>
                        )}
                        <span>{paper.category_label}</span>
                      </div>
                      <div className="ap-research__meta-right">
                        <strong>{paper.venue}</strong>
                        <span className="ap-research__arxiv">{paper.arxiv_id}</span>
                      </div>
                    </div>

                    <h3 id={'paper-title-' + paper.paper_id}>{paper.title}</h3>
                    <p className="ap-research__authors">{paper.authors}</p>
                    <p className="ap-research__method">{paper.core_method}</p>

                    <div className="ap-research__relevance">
                      <strong>与行视棱境的关系</strong>
                      <p>{paper.platform_alignment}</p>
                    </div>

                    <div className="ap-research__footer">
                      <div className="ap-research__links">
                        <a
                          href={paper.paper_url}
                          target="_blank"
                          rel="noreferrer"
                          className="ap-btn-ghost"
                          aria-label={'公开原文 ' + paper.short_name}
                        >
                          公开原文 <ExternalLink size={14} aria-hidden="true" />
                        </a>
                        {paper.pdf_url && (
                          <a
                            href={paper.pdf_url}
                            target="_blank"
                            rel="noreferrer"
                            className="ap-btn-ghost"
                            aria-label={'PDF 全文 ' + paper.short_name}
                          >
                            <FileText size={14} aria-hidden="true" />
                            PDF
                          </a>
                        )}
                        {showCodeLink && (
                          <a
                            href={paper.code_url!}
                            target="_blank"
                            rel="noreferrer"
                            className="ap-btn-ghost"
                            aria-label={'开源仓库或主页 ' + paper.short_name}
                          >
                            <Code2 size={14} aria-hidden="true" />
                            源码 / 主页
                          </a>
                        )}
                        <button
                          type="button"
                          className="ap-btn-ghost"
                          onClick={() => void copyCitation(paper.paper_id, citation)}
                          aria-label={'复制引用 ' + paper.short_name}
                        >
                          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                          {copied ? '已复制' : '引用'}
                        </button>
                      </div>
                      <details>
                        <summary>阅读要点</summary>
                        <p>{paper.practical_value}</p>
                      </details>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="ap-catalog-status ap-card" role="status">
              <strong>{papers.length ? '没有符合条件的文献' : '文献目录暂无内容'}</strong>
              {papers.length > 0 && (
                <button className="ap-btn-ghost" type="button" onClick={clearFilters}>清除筛选</button>
              )}
            </div>
          )}
        </>
      ) : query.isError && !query.isFetching ? (
        <div className="ap-catalog-status ap-card" role="alert">
          <CircleAlert aria-hidden="true" />
          <strong>研究文献暂时无法读取</strong>
          <button className="ap-btn-ghost" type="button" onClick={() => void query.refetch()}>重新加载</button>
        </div>
      ) : (
        <div className="ap-catalog-status ap-card" role="status">正在加载研究文献…</div>
      )}
    </section>
  )
}
