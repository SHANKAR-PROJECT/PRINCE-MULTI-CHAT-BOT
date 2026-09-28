import { useState, useEffect, useRef } from 'react'
import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard, Users, Bot, LogOut, ShieldCheck,
  Menu, Settings, Sun, Moon, ChevronDown, ArrowLeft,
} from 'lucide-react'
import { cn } from '@/utils/cn.util'
import { useAdminAuth } from '@/contexts/AdminAuthContext'
import { useTheme } from '@/contexts/ThemeContext'
import { toggleTheme } from '@/utils/theme.util'
import IconButton from '@/components/ui/buttons/IconButton'
import { ROUTES } from '@/constants/routes.constants'
import {
  H_HEIGHT, H_PX, H_SIDEBAR_WIDTH,
  H_AVATAR, H_AVATAR_TEXT, H_CHEVRON,
  H_DROPDOWN_ITEM, H_DROPDOWN_ICON,
} from '@/constants/header.constants'

const NAV_ITEMS = [
  {
    path: ROUTES.ADMIN.DASHBOARD,
    label: 'Overview',
    icon: LayoutDashboard,
    desc: 'Platform health & stats',
  },
  {
    path: ROUTES.ADMIN.USERS,
    label: 'Users',
    icon: Users,
    desc: 'Registered accounts manage karo',
  },
  {
    path: ROUTES.ADMIN.BOTS,
    label: 'Bot Sessions',
    icon: Bot,
    desc: 'Sab bots monitor karo',
  },
  {
    path: ROUTES.ADMIN.SETTINGS,
    label: 'Settings',
    icon: Settings,
    desc: 'Admin profile & security',
  },
] as const

function SidebarNav({
  activePath,
  user,
  onNavClick,
}: {
  activePath: string
  user: { name?: string | null; email?: string | null } | null
  onNavClick?: () => void
}) {
  const { theme, setTheme } = useTheme()

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Brand header */}
      <div className="shrink-0 px-5 py-5 border-b border-outline-variant/60">
        <Link
          to={ROUTES.ADMIN.DASHBOARD}
          onClick={onNavClick}
          className="flex items-center gap-3 group outline-none"
        >
          <div className="h-9 w-9 shrink-0 rounded-xl bg-primary flex items-center justify-center shadow-sm group-hover:opacity-90 transition-opacity">
            <ShieldCheck className="h-5 w-5 text-on-primary" />
          </div>
          <div className="min-w-0">
            <p className="text-label-lg font-bold text-primary leading-tight">PIKA-BOT</p>
            <p className="text-label-sm text-on-surface-variant leading-tight">Admin Panel</p>
          </div>
        </Link>
      </div>

      {/* Nav items */}
      <nav className="flex-1 px-3 py-5 flex flex-col gap-1 overflow-y-auto" aria-label="Admin navigation">
        <p className="px-3 mb-2 text-label-xs font-semibold text-on-surface-variant/60 uppercase tracking-widest">
          Navigation
        </p>
        {NAV_ITEMS.map(({ path, label, icon: Icon }) => {
          const isActive = activePath === path
          return (
            <Link
              key={path}
              to={path}
              onClick={onNavClick}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-xl text-label-lg font-medium transition-all duration-fast',
                isActive
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:bg-on-surface/[var(--state-hover-opacity)] hover:text-on-surface',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="shrink-0 px-3 py-4 border-t border-outline-variant/60 flex flex-col gap-1">
        {/* Admin identity */}
        {user && (
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-surface-container-high mb-1">
            <div className={cn(
              'flex items-center justify-center rounded-full shrink-0 bg-primary text-on-primary select-none',
              H_AVATAR, H_AVATAR_TEXT,
            )}>
              {(user.name?.[0] ?? 'A').toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-label-md font-semibold text-on-surface truncate">
                {user.name ?? 'Admin'}
              </p>
              <p className="text-label-xs text-on-surface-variant truncate">
                Creator Admin
              </p>
            </div>
          </div>
        )}

        <Link
          to={ROUTES.DASHBOARD.ROOT}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-label-md font-medium text-on-surface-variant hover:bg-on-surface/[var(--state-hover-opacity)] hover:text-on-surface transition-colors"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          Wapas Main App
        </Link>
        <button
          type="button"
          onClick={() => setTheme(toggleTheme(theme))}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-label-md font-medium text-on-surface-variant hover:bg-on-surface/[var(--state-hover-opacity)] hover:text-on-surface transition-colors w-full"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
          {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </button>
      </div>
    </div>
  )
}

function AdminAvatarMenu({
  user,
  onLogout,
}: {
  user: { name?: string | null; email?: string | null } | null
  onLogout: () => void
}) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open])

  const displayName = user?.name ?? 'Admin'
  const firstLetter = displayName[0].toUpperCase()

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${displayName} — account menu`}
        className={cn(
          'flex items-center gap-2 rounded-full transition-opacity duration-fast hover:opacity-80',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
          open && 'opacity-80',
        )}
      >
        <span className={cn(
          'flex items-center justify-center rounded-full shrink-0 bg-primary text-on-primary select-none',
          H_AVATAR, H_AVATAR_TEXT,
        )}>
          {firstLetter}
        </span>
        <ChevronDown className={cn(H_CHEVRON, 'text-on-surface-variant transition-transform duration-fast hidden sm:block', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            'absolute right-0 top-full mt-2 z-dropdown min-w-[220px]',
            'rounded-2xl border border-outline-variant bg-surface',
            'shadow-elevation-3 py-1.5 overflow-hidden',
            '[animation:fade-in-down_150ms_var(--easing-standard-decelerate)_both]',
          )}
        >
          <div className="flex items-center gap-3 px-4 py-3.5 border-b border-outline-variant">
            <span className={cn(
              'flex items-center justify-center rounded-full shrink-0 bg-primary text-on-primary select-none',
              H_AVATAR, H_AVATAR_TEXT,
            )}>
              {firstLetter}
            </span>
            <div className="min-w-0">
              <p className="text-label-md font-semibold text-on-surface truncate">{displayName}</p>
              {user?.email && (
                <p className="text-label-sm text-on-surface-variant truncate">{user.email}</p>
              )}
              <span className="inline-block mt-0.5 text-label-xs font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                Creator Admin
              </span>
            </div>
          </div>

          <Link
            to={ROUTES.DASHBOARD.ROOT}
            role="menuitem"
            onClick={() => setOpen(false)}
            className={cn(H_DROPDOWN_ITEM, 'text-on-surface-variant hover:bg-on-surface/[var(--state-hover-opacity)]')}
          >
            <ArrowLeft className={H_DROPDOWN_ICON} />
            Wapas Main App
          </Link>

          <div className="my-1 border-t border-outline-variant" />

          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onLogout() }}
            className={cn(H_DROPDOWN_ITEM, 'text-error hover:bg-error/[var(--state-hover-opacity)]')}
          >
            <LogOut className={H_DROPDOWN_ICON} />
            Logout
          </button>
        </div>
      )}
    </div>
  )
}

export default function AdminSidebarLayout() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAdminAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const activePath = location.pathname

  const [prevPath, setPrevPath] = useState(activePath)
  if (activePath !== prevPath) {
    setPrevPath(activePath)
    setMobileOpen(false)
  }

  useEffect(() => {
    if (!mobileOpen) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileOpen(false) }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [mobileOpen])

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [mobileOpen])

  const handleLogout = () => {
    logout().catch(() => {}).finally(() => { navigate(ROUTES.ADMIN.ROOT) })
  }

  const currentItem = NAV_ITEMS.find((i) => i.path === activePath)

  return (
    <div className="min-h-screen flex bg-surface-container-high">
      {/* Desktop sidebar */}
      <aside className={cn('hidden md:flex shrink-0 flex-col bg-surface border-r border-outline-variant sticky top-0 h-screen', H_SIDEBAR_WIDTH)}>
        <SidebarNav activePath={activePath} user={user} />
      </aside>

      {/* Mobile scrim */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-drawer bg-scrim/50 md:hidden backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile slide-in drawer */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-modal flex flex-col bg-surface border-r border-outline-variant md:hidden transition-transform duration-normal',
          H_SIDEBAR_WIDTH,
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Mobile admin navigation"
        aria-modal={mobileOpen}
      >
        <SidebarNav activePath={activePath} user={user} onNavClick={() => setMobileOpen(false)} />
      </aside>

      {/* Main content column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <div className={cn('sticky top-0 z-sticky bg-surface border-b border-outline-variant flex items-center gap-3', H_HEIGHT, H_PX)}>
          <IconButton
            icon={<Menu />}
            aria-label="Open navigation"
            variant="text"
            size="md"
            className="md:hidden"
            onClick={() => setMobileOpen(true)}
          />

          {/* Page title — desktop */}
          <div className="hidden md:flex items-center gap-3">
            {currentItem && (
              <>
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <currentItem.icon className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-label-lg font-semibold text-on-surface leading-tight">{currentItem.label}</p>
                  <p className="text-label-xs text-on-surface-variant leading-tight hidden lg:block">{currentItem.desc}</p>
                </div>
              </>
            )}
          </div>

          {/* Page title — mobile centered */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none md:hidden">
            <p className="text-label-lg font-semibold text-on-surface">{currentItem?.label ?? 'Admin'}</p>
          </div>

          {/* Right — badge + avatar */}
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden sm:flex items-center gap-1.5 text-label-sm font-medium text-primary bg-primary/10 px-3 py-1 rounded-full border border-primary/20">
              <ShieldCheck className="h-3.5 w-3.5" />
              Creator Admin
            </span>
            <AdminAvatarMenu user={user} onLogout={handleLogout} />
          </div>
        </div>

        <main className="flex-1 p-5 sm:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
