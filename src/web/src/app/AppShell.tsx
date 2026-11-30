import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Box,
  Cpu,
  FlaskConical,
  Globe,
  LogIn,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { Toaster } from 'sonner'
import { useAuthMutations, useCurrentUser, useHealthReady } from '../services/api/hooks'
import { useStudioStore } from '../stores/useStudioStore'
import { AuthModal } from './AuthModal'

const navItems = [
  { to: '/showcase', label: '公开展厅', icon: Globe },
  { to: '/studio', label: '空间工作台', icon: Box },
  { to: '/benchmarks', label: '学术评测台', icon: FlaskConical },
  { to: '/models', label: '模型与算力', icon: Cpu },
]

export function AppShell() {
  const { pathname } = useLocation()
  const { data: health, isError: healthErr } = useHealthReady()
  const { data: user } = useCurrentUser()
  const { logout } = useAuthMutations()
  const setAuthModalOpen = useStudioStore((s) => s.setAuthModalOpen)

  const isStudio = pathname.startsWith('/studio')
  const isBenchmarks = pathname.startsWith('/benchmarks')
  const isModels = pathname.startsWith('/models')

  const shellSurface = isBenchmarks
    ? 'bg-white'
    : isStudio
      ? 'bg-slate-100/80'
      : isModels
        ? 'bg-slate-50/80'
        : 'bg-[#fafaf9]'

  const mainClass = isStudio
    ? 'w-full flex-1 lg:h-[calc(100vh-3.5rem)] lg:overflow-hidden'
    : isBenchmarks
      ? 'mx-auto w-full max-w-[1280px] flex-1 px-5 py-8 sm:px-8'
      : isModels
        ? 'mx-auto w-full max-w-[1360px] flex-1 px-5 py-7 sm:px-8'
        : 'mx-auto w-full max-w-[1340px] flex-1 px-5 py-8 sm:px-8'

  return (
    <div className={`flex min-h-screen flex-col text-slate-900 ${shellSurface}`}>
      <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div
          className={`mx-auto flex h-14 items-center justify-between gap-4 px-4 sm:px-6 ${
            isStudio ? 'max-w-full' : 'max-w-[1360px]'
          }`}
        >
          <div className="flex items-center gap-6">
            <NavLink to="/showcase" className="group flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-900 bg-slate-900 font-mono text-xs font-bold tracking-tight text-white transition group-hover:bg-teal-700 group-hover:border-teal-700">
                ES
              </span>
              <div className="leading-tight">
                <div className="text-sm font-semibold tracking-tight text-slate-900">
                  EmbodiedSplat <span className="font-normal text-slate-400">·</span> 具身视界
                </div>
                <div className="font-mono text-[10px] tracking-wide text-slate-500 uppercase">
                  Active Spatial Vision &amp; 3DGS
                </div>
              </div>
            </NavLink>

            <nav className="hidden items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-50/80 p-1 md:flex" aria-label="主导航">
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/90'
                        : 'text-slate-600 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon className="h-3.5 w-3.5 text-teal-700" />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums sm:inline-flex ${
                healthErr
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  healthErr ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
              />
              <span>
                {healthErr
                  ? 'API OFFLINE'
                  : `${health?.profile ?? 'local-demo'} · ${health?.checks.engines_registered ?? 0} engines`}
              </span>
            </div>

            <a
              href="/docs"
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:inline-flex"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              OpenAPI
            </a>

            {user ? (
              <div className="flex items-center gap-2">
                <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs sm:flex">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                  <span className="font-medium text-slate-800">{user.display_name}</span>
                  <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-600">
                    {user.role}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => logout.mutate()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  退出
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-teal-800"
              >
                <LogIn className="h-3.5 w-3.5" />
                登录 / 注册
              </button>
            )}
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 px-3 py-1.5 md:hidden">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  isActive ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-200' : 'text-slate-600'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </NavLink>
          ))}
        </div>
      </header>

      <main className={mainClass}>
        <Outlet />
      </main>

      <AuthModal />
      <Toaster position="bottom-right" richColors closeButton />
    </div>
  )
}
