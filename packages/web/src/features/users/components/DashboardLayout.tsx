import { useState, useEffect, useRef, type ComponentType } from 'react'
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Sun,
  Moon,
  ChevronDown,
  LogOut,
  User,
  WifiOff,
  Wifi,
  Menu,
  X,
  Bot,
  Settings,
  ShieldCheck,
} from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import { useUserAuth } from '@/contexts/UserAuthContext'
import { useSnackbar } from '@/contexts/SnackbarContext'
import { toggleTheme } from '@/utils/theme.util'
import { cn } from '@/utils/cn.util'
import IconButton from '@/components/ui/buttons/IconButton'
import UILink from '@/components/ui/typography/Link'
import { ROUTES } from '@/constants/routes.constants'
import { getSocket } from '@/lib/socket.lib'
import {
  H_HEIGHT,
  H_PX,
  H_BRAND_TEXT,
  H_NAV_ITEM,
  H_NAV_ITEM_MOBILE,
  H_MENU_TRIGGER,
  H_CHEVRON,
  H_DROPDOWN_ITEM,
  H_DROPDOWN_ICON,
} from '@/constants/header.constants'

// ============================================================================
// Constants
// ============================================================================

interface NavItem {
  label: string
  href: string
  icon: ComponentType<{ className?: string }>
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.34.16 11.9c0 2.1.55 4.14 1.6 5.94L.05 24l6.3-1.65a11.88 11.88 0 0 0 5.7 1.46h.01c6.55 0 11.88-5.34 11.88-11.9 0-3.18-1.23-6.16-3.42-8.43ZM12.06 21.8h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.22-3.74.98 1-3.64-.24-.38a9.85 9.85 0 0 1-1.52-5.27c0-5.45 4.44-9.89 9.9-9.89a9.83 9.83 0 0 1 7 2.9 9.87 9.87 0 0 1 2.9 7.02c0 5.44-4.43 9.88-9.9 9.88Zm5.42-7.4c-.3-.15-1.77-.87-2.04-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.47-.89-.79-1.49-1.76-1.66-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.1 4.49.71.31 1.27.5 1.7.64.72.23 1.38.2 1.9.12.58-.09 1.77-.72 2.02-1.42.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z" />
    </svg>
  )
}

const navItems: NavItem[] = [
  { label: 'Bot Manager', href: ROUTES.DASHBOARD.ROOT, icon: BotManagerIcon },
  { label: 'WhatsApp Convo', href: ROUTES.DASHBOARD.WHATSAPP_CONVO, icon: WhatsAppIcon },
  { label: 'Prince E2EE Convo', href: ROUTES.DASHBOARD.E2EE_CONVO, icon: ShieldCheck },
  { label: 'Settings', href: ROUTES.DASHBOARD.SETTINGS, icon: SettingsIcon },
]

function BotManagerIcon({ className }: { className?: string }) {
  return <Bot className={className} />
}

function SettingsIcon({ className }: { className?: string }) {
  return <Settings className={className} />
}

function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.href === ROUTES.DASHBOARD.ROOT) {
    const isSecondaryRoute = navItems.some(
      (candidate) =>
        candidate.href !== ROUTES.DASHBOARD.ROOT &&
        (pathname === candidate.href || pathname.startsWith(`${candidate.href}/`)),
    )
    return (
      (pathname === item.href || pathname.startsWith(`${item.href}/`)) &&
      !isSecondaryRoute
    )
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}

// ============================================================================
// NavLink — desktop horizontal nav item
// ============================================================================

function NavLink({ item }: { item: NavItem }) {
  const location = useLocation()

  const isActive = isNavItemActive(item, location.pathname)

  return (
    <UILink
      as={Link}
      to={item.href}
      aria-current={isActive ? 'page' : undefined}
      variant="unstyled"
      className={cn(
        H_NAV_ITEM,
        isActive
          ? 'text-primary'
          : 'text-on-surface-variant hover:text-on-surface',
      )}
    >
      <item.icon className="h-4 w-4 shrink-0" />
      {item.label}
    </UILink>
  )
}

// ============================================================================
// MobileNavLink
// ============================================================================

function MobileNavLink({
  item,
  onClick,
}: {
  item: NavItem
  onClick: () => void
}) {
  const location = useLocation()

  const isActive = isNavItemActive(item, location.pathname)

  return (
    <UILink
      as={Link}
      to={item.href}
      onClick={onClick}
      aria-current={isActive ? 'page' : undefined}
      variant="unstyled"
      className={cn(
        H_NAV_ITEM_MOBILE,
        isActive
          ? 'bg-primary/[var(--state-hover-opacity)] text-primary'
          : 'text-on-surface hover:bg-on-surface/[var(--state-hover-opacity)]',
      )}
    >
      <item.icon className="h-4 w-4 shrink-0" />
      {item.label}
    </UILink>
  )
}

// ============================================================================
// UserMenu — desktop dropdown
// ============================================================================

function UserMenu() {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { user, logout } = useUserAuth()

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open])

  const handleLogout = async () => {
    setOpen(false)
    try {
      await logout()
    } catch (err) {
      console.error('Logout failed:', err)
    }
    navigate(ROUTES.HOME)
  }

  const displayName = user?.name ?? 'User'

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          H_MENU_TRIGGER,
          'text-on-surface transition-colors duration-fast',
          'hover:bg-on-surface/[var(--state-hover-opacity)]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          open && 'bg-on-surface/[var(--state-hover-opacity)]',
        )}
      >
        <span>{displayName}</span>
        <ChevronDown
          className={cn(
            H_CHEVRON,
            'text-on-surface-variant transition-transform duration-fast',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="User menu"
          className={cn(
            'absolute right-0 top-full mt-1 z-dropdown min-w-[172px]',
            'rounded-xl border border-outline-variant bg-surface',
            'shadow-elevation-2 py-1',
            '[animation:fade-in-down_150ms_var(--easing-standard-decelerate)_both]',
          )}
        >
          {/* User info header */}
          <div className="flex items-center gap-3 px-4 py-2.5.5 border-b border-outline-variant">
            <User className={cn(H_DROPDOWN_ICON, 'text-on-surface-variant')} />
            <p className="text-label-md font-medium text-on-surface truncate">
              {displayName}
            </p>
          </div>

          {/* Admin Panel link — always visible, admin panel has own login */}
          <Link
            to="/admin"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={cn(
              H_DROPDOWN_ITEM,
              'text-primary hover:bg-primary/[var(--state-hover-opacity)]',
            )}
          >
            <ShieldCheck className={H_DROPDOWN_ICON} />
            Admin Panel
          </Link>
          <div className="my-1 border-t border-outline-variant" />

          {/* Logout */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void handleLogout()
            }}
            className={cn(
              H_DROPDOWN_ITEM,
              'text-error hover:bg-error/[var(--state-hover-opacity)]',
            )}
          >
            <LogOut className={H_DROPDOWN_ICON} />
            Log out
          </button>
        </div>
      )}
    </div>
  )
}

// ============================================================================
// DashboardLayout
// ============================================================================

/**
 * Dashboard shell with a compact top navbar.
 *
 * Header structure (H_HEIGHT = h-12 / 48px — unified across all shells):
 *   Left:   Cat icon + desktop nav links
 *   Centre: "Prince E2EE Convo" brand text, absolutely centred
 *   Right:  Theme toggle + UserMenu (desktop) | hamburger → drawer (mobile)
 */
export default function DashboardLayout() {
  const { theme, setTheme } = useTheme()
  const { snackbar, setPosition } = useSnackbar()
  const { user, logout } = useUserAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const isDisconnectedRef = useRef(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [prevPath, setPrevPath] = useState(location.pathname)

  const displayName = user?.name ?? 'User'

  if (location.pathname !== prevPath) {
    setPrevPath(location.pathname)
    setMobileOpen(false)
  }

  useEffect(() => {
    if (!mobileOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [mobileOpen])

  useEffect(() => {
    const socket = getSocket()
    if (!socket.connected) socket.connect()

    const handleDisconnect = () => {
      if (isDisconnectedRef.current) return
      isDisconnectedRef.current = true
      setPosition('bottom-right')
      snackbar({
        message: 'You are currently offline.',
        duration: 0,
        icon: <WifiOff className="w-4 h-4" />,
      })
    }

    const handleConnect = () => {
      if (!isDisconnectedRef.current) return
      isDisconnectedRef.current = false
      setPosition('bottom-right')
      snackbar({
        message: 'Your internet connection was restored.',
        duration: 4000,
        icon: <Wifi className="w-4 h-4" />,
      })
    }

    socket.on('disconnect', handleDisconnect)
    socket.on('connect_error', handleDisconnect)
    socket.on('connect', handleConnect)

    return () => {
      socket.off('disconnect', handleDisconnect)
      socket.off('connect_error', handleDisconnect)
      socket.off('connect', handleConnect)
    }
  }, [snackbar, setPosition])

  const handleMobileLogout = async () => {
    setMobileOpen(false)
    try {
      await logout()
    } catch (err) {
      console.error('Logout failed:', err)
    }
    navigate(ROUTES.HOME)
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-container-high text-on-surface">
      {/* ── Header ── */}
      <header className="sticky top-0 z-sticky bg-surface border-b border-outline-variant backdrop-blur">
        <nav
          className={cn(
            'relative max-w-7xl mx-auto flex items-center',
            H_HEIGHT,
            H_PX,
          )}
          aria-label="Dashboard navigation"
        >
          {/* Left: logo + desktop brand + nav links */}
          <div className="flex items-center gap-2 shrink-0">
            <UILink
              as={Link}
              to={ROUTES.DASHBOARD.ROOT}
              variant="unstyled"
              aria-label="Prince E2EE Convo dashboard"
              className="flex items-center gap-2 text-title-lg font-semibold text-primary hover:opacity-80 transition-opacity duration-fast shrink-0"
            >
              <img
                src="/prince-profile.jpg"
                alt="Prince Malhotra"
                className="h-11 w-11 rounded-full object-cover ring-2 ring-primary/40"
              />
            </UILink>

            {/* Desktop: brand text — left-aligned next to the logo */}
            <Link
              to={ROUTES.DASHBOARD.ROOT}
              className={cn(
                'hidden md:inline-flex text-primary hover:opacity-80 transition-opacity duration-fast outline-none focus-visible:ring-2 focus-visible:ring-primary/20 rounded-sm',
                H_BRAND_TEXT,
              )}
            >
              PRINCE E2EE CONVO+BOTS
            </Link>

            <div className="hidden md:flex items-center gap-0.5 ml-2">
              {navItems.map((item) => (
                <NavLink key={item.href} item={item} />
              ))}
            </div>
          </div>

          {/* Mobile: brand — absolutely centred, padded so it never overlaps the logo or hamburger */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none md:hidden px-16">
            <Link
              to={ROUTES.DASHBOARD.ROOT}
              className="pointer-events-auto text-[0.8rem] font-semibold tracking-wide text-primary hover:opacity-80 transition-opacity duration-fast outline-none focus-visible:ring-2 focus-visible:ring-primary/20 rounded-sm truncate"
            >
              PRINCE E2EE CONVO+BOTS
            </Link>
          </div>

          {/* Right: desktop */}
          <div className="hidden md:flex items-center gap-2 ml-auto">
            <IconButton
              icon={theme === 'dark' ? <Sun /> : <Moon />}
              aria-label={
                theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
              }
              variant="text"
              size="md"
              onClick={() => setTheme(toggleTheme(theme))}
            />
            <UserMenu />
          </div>

          {/* Right: mobile hamburger */}
          <div className="flex md:hidden items-center ml-auto">
            <IconButton
              icon={mobileOpen ? <X /> : <Menu />}
              aria-label={
                mobileOpen ? 'Close navigation menu' : 'Open navigation menu'
              }
              variant="text"
              size="md"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
            />
          </div>
        </nav>

        {/* Mobile drawer */}
        {mobileOpen && (
          <div
            role="navigation"
            aria-label="Mobile navigation"
            className={cn(
              'md:hidden border-t border-outline-variant bg-surface',
              '[animation:fade-in-down_150ms_var(--easing-standard-decelerate)_both]',
            )}
          >
            <div className="max-w-7xl mx-auto px-4 py-3 flex flex-col">
              {navItems.map((item) => (
                <MobileNavLink
                  key={item.href}
                  item={item}
                  onClick={() => setMobileOpen(false)}
                />
              ))}

              <div className="my-2 mx-4 border-t border-outline-variant" />

              {/* User identity */}
              <div className="flex items-center gap-3 px-4 py-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
                  <User className="h-4 w-4 text-on-surface-variant" />
                </div>
                <p className="text-label-md font-medium text-on-surface truncate">
                  {displayName}
                </p>
              </div>

              {/* Creator Admin — always visible, admin panel has own login */}
              <Link
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className={cn(
                  H_NAV_ITEM_MOBILE,
                  'text-primary hover:bg-primary/[var(--state-hover-opacity)]',
                )}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Admin Panel
              </Link>

              {/* Logout */}
              <button
                type="button"
                onClick={() => {
                  void handleMobileLogout()
                }}
                className={cn(
                  H_NAV_ITEM_MOBILE,
                  'text-error hover:bg-error/[var(--state-hover-opacity)] mb-0.5',
                )}
              >
                <LogOut className="h-4 w-4 shrink-0" />
                Log out
              </button>

              <div className="my-2 mx-4 border-t border-outline-variant" />

              {/* Theme toggle */}
              <button
                type="button"
                onClick={() => {
                  setTheme(toggleTheme(theme))
                  setMobileOpen(false)
                }}
                className={cn(
                  H_NAV_ITEM_MOBILE,
                  'text-on-surface hover:bg-on-surface/[var(--state-hover-opacity)]',
                )}
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 shrink-0 text-on-surface-variant" />
                ) : (
                  <Moon className="h-4 w-4 shrink-0 text-on-surface-variant" />
                )}
                {theme === 'dark'
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'}
              </button>
            </div>
          </div>
        )}
      </header>
      <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
        <Outlet />
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-outline-variant bg-surface py-3">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <img
              src="/prince-profile.jpg"
              alt="Prince Malhotra"
              className="h-5 w-5 rounded-full object-cover opacity-80"
            />
            <p className="text-label-xs text-on-surface-variant/60">
              Developed by{' '}
              <span className="font-semibold text-on-surface-variant">Prince Malhotra</span>
            </p>
          </div>
          {user?.role === 'admin' && (
            <Link
              to="/admin"
              className="flex items-center gap-1 text-label-xs text-on-surface-variant/40 hover:text-primary transition-colors duration-fast"
              title="Creator Admin Panel"
            >
              <ShieldCheck className="h-3 w-3" />
              Admin
            </Link>
          )}
        </div>
      </footer>
    </div>
  )
}
