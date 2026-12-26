import { Link, Outlet, useLocation } from '@tanstack/react-router'
import { useCurrentUser } from '@/features/auth/api/useAuth'
import { Feedback } from '@/shared/ui/Feedback'
import { Skeleton } from '@/shared/ui/Skeleton'
import { cn } from '@/shared/ui/cn'

const links = [
  { to: '/', label: 'カレンダー' },
  { to: '/payroll', label: '給与' },
  { to: '/workplaces', label: '勤務先' },
  { to: '/settings', label: '設定' },
] as const

export function AppShell() {
  const user = useCurrentUser()
  const calendar = useLocation({ select: ({ pathname }) => pathname === '/' || pathname === '/calendar' })

  return <div className="flex min-h-dvh flex-col">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-3">本文へ移動</a>
    <main id="main" tabIndex={-1} className={cn('mx-auto w-full max-w-3xl pb-[calc(var(--tab-bar-height)+1rem)] sm:px-6 lg:pb-10',
      calendar ? 'sm:pt-4' : 'px-4 pt-4')}>
      {user.isPending ? <Skeleton className="min-h-96" /> : user.data
        ? <Outlet key={user.data.id} /> : <Feedback error={user.error} />}
    </main>
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:bottom-auto lg:-order-1">
      <nav aria-label="メインナビゲーション" className="mx-auto grid max-w-3xl grid-cols-4 sm:px-6">
        {links.map(({ to, label }) => <Link key={to} to={to} activeOptions={{ exact: true, includeSearch: false }}
          className="grid min-h-12 place-items-center px-1 text-sm font-medium text-stone-600 hover:bg-stone-100"
          activeProps={{ className: 'bg-stone-100 text-zinc-900' }}>
          {label}
        </Link>)}
      </nav>
    </div>
  </div>
}
