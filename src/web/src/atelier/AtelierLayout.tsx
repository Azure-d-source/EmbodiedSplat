import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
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
  const paper =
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
        <footer className="at-footer">
          <span>© 2026 行视棱境 — 面向具身智能体的主动视角规划与保边三维高斯重构系统</span>
          <span className="inline-flex flex-wrap items-center gap-4">
            <a href="/#about-us" className="hover:underline">关于我们</a>
            <a
              href="https://github.com/Azure-d-source/EmbodiedSplat"
              target="_blank"
              rel="noreferrer"
              className="hover:underline"
            >
              GitHub 仓库
            </a>
            <a href="/docs" target="_blank" rel="noreferrer" className="hover:underline">
              OpenAPI 3.1
            </a>
            <span>EMBODIED-NBV · DA3-BASE · SE-GATE · DMOS · 3DGS · SOG</span>
          </span>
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
