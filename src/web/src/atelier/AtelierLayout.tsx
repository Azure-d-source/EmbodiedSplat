import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ArrowUpRight, LogOut } from 'lucide-react'
import { Toaster, toast } from 'sonner'
import { formatApiError } from '../services/api/client'
import { useAuthMutations, useCurrentUser, useHealthReady } from '../services/api/hooks'
import { useStudioStore } from '../stores/useStudioStore'
import { AuthModal } from '../app/AuthModal'
import '../styles/atelier.css'

const NAV = [
  { to: '/', label: '首页', end: true },
  { to: '/studio', label: '空间工作台' },
  { to: '/replay', label: '车载重建' },
  { to: '/lab', label: '科研评测台' },
  { to: '/showcase', label: '公开展厅' },
  { to: '/applications', label: '行业应用' },
]

export function AtelierLayout() {
  const { pathname } = useLocation()
  const homeTheme = useStudioStore((s) => s.homeTheme)
  const studioTheme = useStudioStore((s) => s.studioTheme)
  const labTheme = useStudioStore((s) => s.labTheme)
  const showcaseTheme = useStudioStore((s) => s.showcaseTheme)
  const applicationsTheme = useStudioStore((s) => s.applicationsTheme)
  const isHome = pathname === '/'
  const isStudio = pathname.startsWith('/studio')
  const isLab = pathname.startsWith('/lab')
  const isShowcase = pathname.startsWith('/showcase')
  const isApplications = pathname.startsWith('/applications')
  const isReplay = pathname.startsWith('/replay')
  const paper =
    isReplay ||
    (isHome && homeTheme !== 'observatory') ||
    (isLab && labTheme !== 'darkroom') ||
    (isStudio && studioTheme !== 'obsidian') ||
    (isApplications && applicationsTheme !== 'obsidian') ||
    (isShowcase && showcaseTheme !== 'gallery')
  const [scrolled, setScrolled] = useState(false)
  const { data: health, isError: healthErr } = useHealthReady()
  const { data: user } = useCurrentUser()
  const { logout } = useAuthMutations()
  const openAuth = useStudioStore((s) => s.openAuth)

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  useEffect(() => { window.scrollTo({ top: 0 }) }, [pathname])

  const themeClass = isHome
    ? `at--home at--home-${homeTheme}`
    : isStudio
      ? `at--studio at--studio-${studioTheme}`
      : isLab
        ? `at--lab at--lab-${labTheme}`
        : isShowcase
          ? `at--showcase at--showcase-${showcaseTheme}`
          : isApplications
            ? `at--apps at--apps-${applicationsTheme}`
            : ''

  return (
    <div className={`at ${paper ? 'at--paper' : ''} ${themeClass}`}>
      <div className="at-grain" aria-hidden="true" />
      <header className={`at-header ${scrolled || pathname !== '/' ? 'is-scrolled' : ''} ${isStudio ? 'at-header--studio' : ''}`}>
        <NavLink to="/" className="at-brand" aria-label="行视棱境 首页">
          <span className="at-brand__mark"><i /><i /><span /></span>
          <span className="at-brand__name">行视棱境<small>EMBODIED-NBV · SE-DGS</small></span>
        </NavLink>
        <nav className="at-nav" aria-label="主导航">
          {NAV.map((n, i) => (
            <NavLink key={n.to} to={n.to} end={n.end}>
              <span className="idx">0{i + 1}</span>{n.label}
            </NavLink>
          ))}
        </nav>
        <div className="at-auth">
          <span
            className={`hidden xl:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] ${
              healthErr
                ? 'border-rose-400/40 bg-rose-500/10 text-rose-400'
                : paper
                  ? 'border-slate-300 bg-white/75 text-slate-700'
                  : 'border-white/15 bg-white/5 text-slate-300'
            }`}
            title="后端实时健康探针 (/api/v1/health/ready)"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${healthErr ? 'bg-rose-500' : 'bg-emerald-500'}`} />
            {healthErr ? 'API OFFLINE' : `${health?.profile ?? 'local'} · ${health?.checks.engines_registered ?? 0} engines`}
          </span>
          {user ? (
            <>
              <span className="at-user"><i />{user.display_name}</span>
              <button type="button" className={`at-btn ${paper ? 'at-btn--ghost-paper' : ''}`} onClick={() => logout.mutate(undefined, { onSuccess: () => toast('已安全退出'), onError: (e) => toast.error(formatApiError(e)) })}>
                <LogOut /> 退出
              </button>
            </>
          ) : (
            <>
              <button type="button" className={`at-btn ${paper ? 'at-btn--ghost-paper' : ''}`} onClick={() => openAuth('login')}>登录</button>
              <button type="button" className="at-btn at-btn--ember" onClick={() => openAuth('register')}>
                注册 <ArrowUpRight />
              </button>
            </>
          )}
        </div>
      </header>
      <Suspense fallback={<div className="grid h-screen place-items-center at-mono text-xs opacity-60">LOADING INSTRUMENT…</div>}>
        <Outlet />
      </Suspense>
      {!isStudio && (
        <footer
          className="relative mt-14 overflow-hidden text-[#0f1f38]"
          style={{
            background: 'linear-gradient(180deg, #dcebfa 0%, #e9f3fd 52%, #d5e6f8 100%)',
            borderTop: '1px solid rgba(29, 86, 184, 0.16)',
          }}
        >
          {/* Top 1px iridescent sapphire-gold aurora hairline */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-px"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(29,86,184,0.45) 28%, rgba(217,119,6,0.45) 52%, rgba(2,132,199,0.45) 76%, transparent 100%)',
            }}
            aria-hidden="true"
          />
          {/* Subtle architectural optical coordinate grid texture */}
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.48]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(29,86,184,0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(29,86,184,0.11) 1px, transparent 1px)',
              backgroundSize: '36px 36px',
              maskImage: 'radial-gradient(ellipse 85% 90% at 50% 0%, #000 35%, transparent 100%)',
              WebkitMaskImage: 'radial-gradient(ellipse 85% 90% at 50% 0%, #000 35%, transparent 100%)',
            }}
            aria-hidden="true"
          />
          {/* Soft ambient radial light-field glow */}
          <div
            className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full opacity-35 blur-3xl"
            style={{ background: 'radial-gradient(circle, #60a5fa 0%, transparent 70%)' }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -right-24 bottom-0 h-64 w-64 rounded-full opacity-25 blur-3xl"
            style={{ background: 'radial-gradient(circle, #fbbf24 0%, transparent 70%)' }}
            aria-hidden="true"
          />

          <div className="relative mx-auto max-w-[1340px] px-6 py-12">
            <div className="grid gap-10 md:grid-cols-12">
              {/* Brand & Research Identity */}
              <div className="space-y-4 md:col-span-5">
                <div className="flex items-center gap-3">
                  <span
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#1d56b8]/25 bg-white/85 shadow-[0_8px_22px_-8px_rgba(29,86,184,0.35)]"
                    aria-hidden="true"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#1d56b8]" fill="none" stroke="currentColor" strokeWidth="1.6">
                      <circle cx="12" cy="12" r="9" strokeOpacity="0.35" />
                      <polygon points="12,4 19,16 5,16" stroke="#c86819" strokeWidth="1.5" />
                      <circle cx="12" cy="12" r="2.2" fill="#1d56b8" stroke="none" />
                    </svg>
                  </span>
                  <div>
                    <div className="text-base font-bold tracking-wider text-[#0f1f38]">
                      行视棱境 · EmbodiedSplat
                    </div>
                    <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#1d56b8]">
                      SE-DGS v1.5 · ACTIVE 3D GAUSSIAN SPLATTING PLATFORM
                    </div>
                  </div>
                </div>
                <p className="max-w-md text-xs leading-relaxed text-[#425b7c]">
                  面向具身智能体的主动视角规划与结构证据驱动三维高斯重构平台。整合有符号三态门控（B1 SE-Gate）、双粒度几何正则（DMOS）与 PlayCanvas SOG 零插件流式交付。
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[10px]">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1d56b8]/18 bg-white/80 px-2.5 py-1 text-[#0f1f38]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        healthErr ? 'bg-slate-400' : 'bg-emerald-500 shadow-[0_0_8px_#10b981]'
                      }`}
                    />
                    {healthErr
                      ? 'STATIC PREVIEW'
                      : `${health?.profile ?? 'local-demo'} · ${health?.checks.engines_registered ?? 0} ENGINES`}
                  </span>
                  <span className="rounded-full border border-[#1d56b8]/20 bg-[#1d56b8]/8 px-2.5 py-1 font-semibold text-[#1d56b8]">
                    MIT LICENSE
                  </span>
                  <span className="rounded-full border border-amber-600/20 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-800">
                    5-LAYER DDD · REACT 19
                  </span>
                </div>
              </div>

              {/* Platform Navigation */}
              <div className="space-y-3 md:col-span-3">
                <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#1d56b8]">
                  平台导航 · PLATFORM
                </div>
                <ul className="space-y-2 text-xs text-[#3b5578]">
                  <li><Link to="/" className="transition hover:text-[#0f1f38] hover:underline">01 · 首页光场与模型总览</Link></li>
                  <li><Link to="/studio" className="transition hover:text-[#0f1f38] hover:underline">02 · 空间重建工作台</Link></li>
                  <li><Link to="/lab" className="transition hover:text-[#0f1f38] hover:underline">03 · 科研评测实验台</Link></li>
                  <li><Link to="/showcase" className="transition hover:text-[#0f1f38] hover:underline">04 · 多维视觉公开展厅</Link></li>
                  <li><Link to="/applications" className="transition hover:text-[#0f1f38] hover:underline">05 · 行业应用与载体档案</Link></li>
                </ul>
              </div>

              {/* Open-Source Repository & Developer Specs */}
              <div className="space-y-3 md:col-span-4">
                <div className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-amber-800">
                  开源仓库与接口规范 · RESOURCES
                </div>
                <ul className="space-y-2 text-xs text-[#3b5578]">
                  <li>
                    <a
                      href="https://github.com/Azure-d-source/EmbodiedSplat"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-[#0f1f38] transition hover:text-[#1d56b8] hover:underline"
                    >
                      GitHub 开源主仓库 · Azure-d-source/EmbodiedSplat <ArrowUpRight className="h-3.5 w-3.5 text-[#1d56b8]" />
                    </a>
                  </li>
                  <li>
                    <a
                      href="https://github.com/Azure-d-source/EmbodiedSplat/issues"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 transition hover:text-[#1d56b8] hover:underline"
                    >
                      GitHub Issues · 复现反馈与技术交流 <ArrowUpRight className="h-3 w-3 opacity-75" />
                    </a>
                  </li>
                  <li>
                    <a
                      href="/docs"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 transition hover:text-[#1d56b8] hover:underline"
                    >
                      OpenAPI 3.1 交互接口文档 (/docs) <ArrowUpRight className="h-3 w-3 opacity-75" />
                    </a>
                  </li>
                  <li>
                    <a
                      href="/api/v1/health/ready"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#4c678b] transition hover:text-[#1d56b8] hover:underline"
                    >
                      GET /api/v1/health/ready · 运行态探针 <ArrowUpRight className="h-3 w-3 opacity-75" />
                    </a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#1d56b8]/12 pt-5 font-mono text-[10.5px] text-[#536f93]">
              <span>© 2026 行视棱境 · EmbodiedSplat Research Platform. Released under MIT License.</span>
              <span className="text-[#3b5578]">
                NVIDIA RTX PRO 6000 · NVIDIA H200 · NVIDIA RTX 4060 · SE-DGS v1.5 · PLAYCANVAS SOG
              </span>
            </div>
          </div>
        </footer>
      )}
      <AuthModal />
      <Toaster position="top-center" offset={74} theme={paper ? 'light' : 'dark'} richColors closeButton />
    </div>
  )
}

/** Adds .is-in when the element scrolls into view (once). */
export function useReveal<T extends HTMLElement>(threshold = 0.2) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { el.classList.add('is-in'); io.disconnect() }
    }, { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return ref
}

export function Reveal({ children, delay = 0, className = '', as: Tag = 'div' }: { children: ReactNode; delay?: number; className?: string; as?: 'div' | 'section' | 'h2' | 'p' }) {
  const ref = useReveal<HTMLDivElement>()
  return <Tag ref={ref as never} className={`at-reveal ${className}`} style={{ ['--d' as string]: `${delay}s` }}>{children}</Tag>
}

/** Line-masked text reveal; each word slides up from its own mask. */
export function SplitText({ text, delay = 0 }: { text: string; delay?: number }) {
  const ref = useReveal<HTMLSpanElement>(0.1)
  const parts = Array.from(text)
  return (
    <span ref={ref} className="at-split" style={{ ['--d' as string]: `${delay}s` }} aria-label={text}>
      {parts.map((ch, i) => (
        <span key={i} aria-hidden="true"><span style={{ ['--i' as string]: i }}>{ch === ' ' ? '\u00a0' : ch}</span></span>
      ))}
    </span>
  )
}

/** Count up once visible — numbers feel earned, not printed. */
export function CountUp({ value, decimals = 0, duration = 1200 }: { value: number; decimals?: number; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [v, setV] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let raf = 0
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        const t0 = performance.now()
        const tick = (t: number) => {
          const k = Math.min((t - t0) / duration, 1)
          setV(value * (1 - Math.pow(1 - k, 4)))
          if (k < 1) raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
      },
      { threshold: 0.05 },
    )
    io.observe(el)
    return () => { io.disconnect(); cancelAnimationFrame(raf) }
  }, [value, duration])
  return <span ref={ref} className="at-num">{v.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>
}
