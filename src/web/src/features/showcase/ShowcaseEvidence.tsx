import { useState } from 'react'
import { ArrowDownUp, ArrowUpRight, Camera, MoveHorizontal } from 'lucide-react'
import { Link } from 'react-router-dom'
import { R7, formatCount } from './media'

export function ShowcaseEvidence() {
  const [split, setSplit] = useState(50)
  const [reference, setReference] = useState(false)

  return (
    <section id="showcase-evidence" className="showcase-section showcase-evidence" aria-labelledby="showcase-evidence-title">
      <div className="showcase-section__heading">
        <div>
          <p className="showcase-kicker"><ArrowDownUp aria-hidden="true" /> 视角覆盖实验</p>
          <h2 id="showcase-evidence-title">多看一面，重建差在哪？</h2>
        </div>
        <p>拖动分隔线，观察样件背面的标牌和边缘。</p>
      </div>

      <div className="showcase-evidence__card">
        <figure className="showcase-compare">
          <div className="showcase-compare__media">
            {reference ? (
              <img
                src={`${R7.baseUrl}/comparison-reference.webp`}
                alt="R7 样件 172.5° 留出机位的原始仿真渲染"
                width={480}
                height={360}
                loading="lazy"
              />
            ) : (
              <>
                <img
                  src={`${R7.baseUrl}/comparison-orbit.webp`}
                  alt="24 帧环拍后重建出的 R7 样件背面"
                  width={480}
                  height={360}
                  loading="lazy"
                />
                <img
                  className="showcase-compare__front"
                  style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
                  src={`${R7.baseUrl}/comparison-front.webp`}
                  alt="9 帧正面采集后重建出的同机位画面"
                  width={480}
                  height={360}
                  loading="lazy"
                />
                <div className="showcase-compare__handle" style={{ left: `${split}%` }} aria-hidden="true">
                  <span><MoveHorizontal /></span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={split}
                  onChange={(event) => setSplit(event.currentTarget.valueAsNumber)}
                  aria-label="重建画面对比"
                  aria-valuetext={`正面采集画面占 ${split}%，环拍画面占 ${100 - split}%`}
                />
              </>
            )}
            <span className="showcase-compare__label showcase-compare__label--left">
              {reference ? '留出参考帧' : `正面采集 · ${R7.frontViews} 帧`}
            </span>
            {!reference && (
              <span className="showcase-compare__label showcase-compare__label--right">
                {R7.frameCount} 帧环拍
              </span>
            )}
          </div>
          <figcaption>
            <span>R7 仿真样件 · {R7.holdoutAngle}° 留出机位</span>
            <button type="button" aria-pressed={reference} onClick={() => setReference(!reference)}>
              <Camera aria-hidden="true" />{reference ? '返回画面对比' : '查看参考帧'}
            </button>
          </figcaption>
        </figure>

        <div className="showcase-evidence__content">
          <h3>背面重建的前景 PSNR</h3>
          <dl className="showcase-evidence__scores">
            <div><dt>正面采集</dt><dd>{R7.frontPsnr.toFixed(2)} <small>dB</small></dd></div>
            <div><dt>环拍采集</dt><dd>{R7.orbitPsnr.toFixed(2)} <small>dB</small></dd></div>
          </dl>
          <p>两组各训练 {formatCount(R7.steps)} 步，使用对应机位的 RGB-D 点初始化。数值来自这个留出视角的展品前景。</p>
          <Link to="/benchmarks" className="showcase-text-link">进入学术评测台 <ArrowUpRight aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  )
}
