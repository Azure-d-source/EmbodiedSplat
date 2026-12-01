import { useEffect, useState } from 'react'
import { KeyRound, Sparkles, UserPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import { formatApiError } from '../services/api/client'
import { useAuthMutations, useHealthReady } from '../services/api/hooks'
import { useStudioStore } from '../stores/useStudioStore'

export function AuthModal() {
  const open = useStudioStore((s) => s.authModalOpen)
  const modalTab = useStudioStore((s) => s.authModalTab)
  const setOpen = useStudioStore((s) => s.setAuthModalOpen)
  const { data: health } = useHealthReady()
  const { login, register, demoLogin } = useAuthMutations()

  const [tab, setTab] = useState<'login' | 'register'>(modalTab)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [teamName, setTeamName] = useState('')
  const [errMsg, setErrMsg] = useState('')

  useEffect(() => {
    if (open) {
      setTab(modalTab)
      setErrMsg('')
    }
  }, [open, modalTab])

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, setOpen])

  if (!open) return null

  const isLocalDemo = health?.profile !== 'team-prod'
  const busy = login.isPending || register.isPending || demoLogin.isPending

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrMsg('')
    try {
      if (tab === 'login') {
        await login.mutateAsync({ email, password })
        toast.success('已登录行视棱境工作台')
      } else {
        await register.mutateAsync({
          email,
          password,
          display_name: displayName,
          team_name: teamName.trim() || undefined,
        })
        toast.success('注册成功，已进入空间工作台')
      }
      setOpen(false)
    } catch (err) {
      setErrMsg(formatApiError(err))
    }
  }

  async function handleDemoLogin() {
    setErrMsg('')
    try {
      await demoLogin.mutateAsync()
      toast.success('已进入 local-demo 演示团队工作台')
      setOpen(false)
    } catch (err) {
      setErrMsg(formatApiError(err))
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
      role="dialog"
      aria-modal="true"
      aria-label="账号认证"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="font-mono text-[10px] font-semibold tracking-widest uppercase text-teal-700">
              Identity &amp; Workspace Access
            </div>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">
              进入行视棱境工作台
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              解锁素材上传、双载体 NBV 仿真、重建调度与深度消融对比
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="关闭认证弹窗"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isLocalDemo && (
          <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/70 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-teal-950">local-demo 本地演示模式</p>
                <p className="mt-0.5 text-[11px] text-teal-800/80">
                  免填账号密码，一键体验完整团队管理员权限
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDemoLogin()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-teal-800 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                本地演示一键登录
              </button>
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 rounded-lg border border-slate-200/80 bg-slate-100/80 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setTab('login')
              setErrMsg('')
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition ${
              tab === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            账号登录
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register')
              setErrMsg('')
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition ${
              tab === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            注册新成员
          </button>
        </div>

        <form className="mt-4 space-y-3" onSubmit={(e) => void handleSubmit(e)}>
          <div>
            <label className="block text-xs font-medium text-slate-700">邮箱地址</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="researcher@example.com"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            />
          </div>

          {tab === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700">显示昵称</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="例如：张研究员"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  新建团队名称（留空则加入默认演示团队）
                </label>
                <input
                  type="text"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="可选，填写则成为该团队管理员"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">
              密码（{tab === 'register' ? '至少 8 位' : '输入账号密码'}）
            </label>
            <input
              type="password"
              required
              minLength={tab === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            />
          </div>

          {errMsg && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {errMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {busy ? '处理中…' : tab === 'login' ? '立即登录' : '注册并进入工作台'}
          </button>
        </form>
      </div>
    </div>
  )
}
