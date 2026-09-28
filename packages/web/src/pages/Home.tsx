import { Helmet } from '@dr.pogodin/react-helmet'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import {
  ArrowRight, Zap, Bot, LayoutDashboard, Globe,
  Cookie, FileJson, Shield, CheckCircle, MessageCircle,
  ExternalLink, ChevronRight, Terminal, Info, Download,
  Smartphone, ChevronDown, ChevronUp,
} from 'lucide-react'
import Button from '@/components/ui/buttons/Button'
import { ROUTES } from '@/constants/routes.constants'
import { useUserAuth } from '@/contexts/UserAuthContext'

// ── Platform icons ────────────────────────────────────────────────────────────

function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className={className} fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
    </svg>
  )
}

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className={className} fill="currentColor" aria-hidden="true">
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  )
}

function FacebookPageIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className={className} fill="currentColor" aria-hidden="true">
      <path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" />
    </svg>
  )
}

function FacebookMessengerIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.24 0 0 4.952 0 11.64c0 3.499 1.434 6.521 3.769 8.61a.96.96 0 0 1 .323.683l.065 2.135a.96.96 0 0 0 1.347.85l2.381-1.053a.96.96 0 0 1 .641-.046A13 13 0 0 0 12 23.28c6.76 0 12-4.952 12-11.64S18.76 0 12 0m6.806 7.44c.522-.03.971.567.63 1.094l-4.178 6.457a.707.707 0 0 1-.977.208l-3.87-2.504a.44.44 0 0 0-.49.007l-4.363 3.01c-.637.438-1.415-.317-.995-.966l4.179-6.457a.706.706 0 0 1 .977-.21l3.87 2.505c.15.097.344.094.491-.007l4.362-3.008a.7.7 0 0 1 .364-.13" />
    </svg>
  )
}

// ── Data ──────────────────────────────────────────────────────────────────────

const PLATFORMS = [
  { name: 'Discord',   Icon: DiscordIcon,           bg: 'bg-[#5865F2]/10 text-[#5865F2]' },
  { name: 'Telegram',  Icon: TelegramIcon,           bg: 'bg-[#26A5E4]/10 text-[#26A5E4]' },
  { name: 'FB Page',   Icon: FacebookPageIcon,       bg: 'bg-[#0866FF]/10 text-[#0866FF]' },
  { name: 'Messenger', Icon: FacebookMessengerIcon,  bg: 'bg-[#0084FF]/10 text-[#0084FF]' },
] as const

const FEATURES = [
  { Icon: Globe,          title: 'Multi-Platform',        description: 'Discord, Telegram, Facebook Page, aur Messenger — ek hi codebase se sab chalao.' },
  { Icon: Bot,            title: 'Multi-Bot Sessions',    description: 'Ek saath multiple bot sessions run karo — har bot ka apna prefix, commands, aur admins.' },
  { Icon: LayoutDashboard,title: 'Unified Dashboard',     description: 'Live logs, command toggle, credentials update — sab ek jagah se manage karo.' },
  { Icon: Zap,            title: 'Live Session Control',  description: 'Start, stop, restart — bina server reboot ya redeploy ke turant changes lagao.' },
] as const

// ── Expandable Method Card ────────────────────────────────────────────────────

function MethodCard({
  icon: Icon,
  title,
  subtitle,
  badge,
  badgeColor,
  accentColor,
  steps,
  tip,
  children,
}: {
  icon: React.ElementType
  title: string
  subtitle: string
  badge?: string
  badgeColor?: string
  accentColor: string
  steps: { num: string; text: string }[]
  tip: string
  children?: React.ReactNode
}) {
  const [open, setOpen] = useState(true)
  return (
    <div className={`flex flex-col gap-0 rounded-2xl border-2 bg-surface shadow-elevation-1 overflow-hidden`} style={{ borderColor: `${accentColor}40` }}>
      {/* Header — clickable to collapse */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-3 p-5 text-left hover:bg-surface-container/40 transition-colors"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: `${accentColor}18`, color: accentColor }}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-title-md font-bold text-on-surface">{title}</p>
          <p className="text-label-sm text-on-surface-variant">{subtitle}</p>
        </div>
        {badge && (
          <span className={`rounded-full px-2.5 py-1 text-label-xs font-semibold uppercase tracking-wide ${badgeColor}`}>
            {badge}
          </span>
        )}
        {open ? <ChevronUp className="h-4 w-4 text-on-surface-variant shrink-0" /> : <ChevronDown className="h-4 w-4 text-on-surface-variant shrink-0" />}
      </button>

      {open && (
        <div className="flex flex-col gap-4 px-5 pb-5">
          {/* Download links */}
          {children}

          {/* Steps */}
          <div className="flex flex-col gap-2.5">
            {steps.map((s) => (
              <div key={s.num} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-label-xs font-bold" style={{ background: `${accentColor}18`, color: accentColor }}>
                  {s.num}
                </span>
                <p className="text-body-sm text-on-surface-variant leading-snug pt-0.5">{s.text}</p>
              </div>
            ))}
          </div>

          {/* Tip box */}
          <div className="rounded-xl bg-surface-container p-3.5 border border-outline-variant/60">
            <div className="flex items-start gap-2">
              <Info className="h-4 w-4 shrink-0 text-primary mt-0.5" />
              <p className="text-body-xs text-on-surface-variant">{tip}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── App Logo with fallback ────────────────────────────────────────────────────

function AppLogo({
  src, alt, fallbackLetter, bg, color,
}: { src: string; alt: string; fallbackLetter: string; bg: string; color: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <span
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-title-lg font-bold"
        style={{ background: bg, color }}
      >
        {fallbackLetter}
      </span>
    )
  }
  return (
    <img
      src={src}
      alt={alt}
      className="h-12 w-12 shrink-0 rounded-2xl object-cover"
      onError={() => setFailed(true)}
    />
  )
}

// ── Download Button ───────────────────────────────────────────────────────────

function DownloadBtn({
  href, label, sub, color = '#0084FF',
}: { href: string; label: string; sub: string; color?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2.5 rounded-xl border border-outline-variant bg-surface-container px-4 py-2.5 text-left hover:shadow-elevation-1 transition-shadow"
    >
      <Download className="h-4 w-4 shrink-0" style={{ color }} />
      <div className="min-w-0">
        <p className="text-label-md font-semibold text-on-surface leading-tight">{label}</p>
        <p className="text-label-xs text-on-surface-variant truncate">{sub}</p>
      </div>
      <ExternalLink className="h-3.5 w-3.5 ml-auto shrink-0 text-on-surface-variant/50" />
    </a>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function HomePage() {
  const { isAuthenticated } = useUserAuth()

  return (
    <div className="flex flex-col">
      <Helmet>
        <title>Prince Bot - PIKA AI Messenger Bot</title>
        <meta name="description" content="Prince Bot is a PIKA AI Messenger Bot for Facebook Messenger automation, AI chat, commands, media tools and chatbot features." />
        <meta name="keywords" content="Prince Bot, PIKA Bot, Messenger Bot, Facebook Messenger Bot, AI Chat Bot, Prince AI" />
      </Helmet>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* HERO                                                               */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="relative overflow-hidden min-h-[calc(100vh-64px)] flex items-center">
        <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: 'radial-gradient(circle, rgb(var(--color-outline-variant) / 0.6) 1px, transparent 1px)', backgroundSize: '28px 28px' }} />
        <div className="pointer-events-none absolute -top-40 -left-40 h-[600px] w-[600px] rounded-full bg-primary/5 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -right-20 h-[400px] w-[400px] rounded-full bg-tertiary/5 blur-3xl" />

        <div className="relative z-10 w-full max-w-6xl mx-auto px-6 pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">

            {/* Left */}
            <div className="flex flex-col gap-8">
              <div className="flex flex-col items-start gap-3" style={{ animation: 'fade-in-down 400ms var(--easing-emphasized-decelerate) both' }}>
                <div className="relative w-24 h-24 lg:w-28 lg:h-28">
                  <div className="absolute inset-0 rounded-full bg-primary/20 blur-md scale-110" />
                  <img src="/prince-malhotra.jpg" alt="Prince Malhotra" className="relative w-full h-full rounded-full object-cover object-top ring-[3px] ring-primary/60 shadow-elevation-3" />
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-label-lg font-bold tracking-widest text-primary uppercase">Prince Malhotra</span>
                  <span className="text-label-sm font-medium tracking-[0.2em] text-on-surface-variant uppercase">Developer · Prince Bot</span>
                </div>
              </div>

              <div className="inline-flex items-center gap-2 w-fit rounded-full border border-outline-variant bg-surface px-3.5 py-1.5 shadow-elevation-1" style={{ animation: 'fade-in-down 400ms 50ms var(--easing-emphasized-decelerate) both' }}>
                <span className="h-2 w-2 rounded-full bg-success animate-pulse" />
                <span className="text-label-sm font-medium text-on-surface-variant">Multi-platform · Multi-bot · Open source</span>
              </div>

              <div className="flex flex-col gap-3">
                <div style={{ animation: 'fade-in-down 500ms 80ms var(--easing-emphasized-decelerate) both' }}>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/20 px-3 py-1 text-label-sm font-semibold text-primary tracking-wide">
                    Prince Bot · PIKA AI Messenger Bot
                  </span>
                </div>
                <h1 className="font-brand text-display-sm font-semibold text-on-surface leading-[1.1] tracking-tight" style={{ animation: 'fade-in-down 500ms 100ms var(--easing-emphasized-decelerate) both' }}>
                  Write once.<br />
                  <span className="text-primary">Deploy everywhere.</span>
                </h1>
                <p className="text-body-lg text-on-surface-variant max-w-lg leading-relaxed" style={{ animation: 'fade-in-down 500ms 200ms var(--easing-emphasized-decelerate) both' }}>
                  Prince Bot (PIKA AI Messenger Bot) — Discord, Telegram, Facebook Page, aur Messenger sab ek dashboard se. Facebook bots ke liye{' '}
                  <span className="text-primary font-medium">Cookies</span> aur{' '}
                  <span className="text-primary font-medium">Appstate</span> dono supported hain.
                </p>
              </div>

              <div className="flex flex-wrap gap-2" style={{ animation: 'fade-in-down 500ms 300ms var(--easing-emphasized-decelerate) both' }}>
                {PLATFORMS.map((p) => (
                  <span key={p.name} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-label-sm font-medium ${p.bg}`}>
                    <p.Icon className="h-3.5 w-3.5" />{p.name}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3" style={{ animation: 'fade-in-down 500ms 400ms var(--easing-emphasized-decelerate) both' }}>
                {isAuthenticated ? (
                  <Button as={Link} to={ROUTES.DASHBOARD.ROOT} variant="filled" color="primary" size="lg" leftIcon={<LayoutDashboard className="h-4 w-4" />}>
                    Go to Dashboard
                  </Button>
                ) : (
                  <>
                    <Button as={Link} to={ROUTES.SIGNUP} variant="filled" color="primary" size="lg" leftIcon={<ArrowRight className="h-4 w-4" />}>
                      Get Started Free
                    </Button>
                    <Button as={Link} to={ROUTES.LOGIN} variant="outline" color="primary" size="lg">Sign In</Button>
                  </>
                )}
                <a href="https://t.me/DevPrince7295" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface px-4 py-2.5 text-label-md font-medium text-on-surface hover:shadow-elevation-1 transition-shadow">
                  <TelegramIcon className="h-4 w-4 text-[#26A5E4]" />Contact Dev
                </a>
              </div>
            </div>

            {/* Right: mock terminal */}
            <div className="hidden lg:block" style={{ animation: 'fade-in-down 600ms 200ms var(--easing-emphasized-decelerate) both' }}>
              <div className="rounded-2xl overflow-hidden border border-outline-variant bg-surface shadow-elevation-3">
                <div className="flex items-center gap-3 border-b border-outline-variant bg-surface-container px-4 py-3">
                  <div className="flex gap-1.5">
                    <span className="h-3 w-3 rounded-full bg-error/60" />
                    <span className="h-3 w-3 rounded-full bg-warning/60" />
                    <span className="h-3 w-3 rounded-full bg-success/60" />
                  </div>
                  <span className="ml-1 font-mono text-label-sm text-on-surface-variant">pika-bot — session manager</span>
                </div>
                <div className="flex flex-col gap-0 p-4">
                  <p className="mb-3 text-label-sm font-medium text-on-surface-variant uppercase tracking-wider">Active Sessions</p>
                  {PLATFORMS.map((p, i) => (
                    <div key={p.name} className="flex items-center justify-between rounded-xl p-3 border border-outline-variant/40 bg-surface-container-low mb-3 last:mb-0" style={{ animation: `fade-in-down 400ms ${380 + i * 70}ms var(--easing-emphasized-decelerate) both` }}>
                      <div className="flex items-center gap-3">
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${p.bg}`}>
                          <p.Icon className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-label-md font-semibold text-on-surface">{p.name} Bot</p>
                          <p className="text-label-sm text-on-surface-variant font-mono">prefix: /</p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-label-sm text-success font-medium">
                        <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />Online
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ANDROID TOOLS — DOWNLOAD SECTION                                  */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-20 px-6 bg-surface-container-low border-y border-outline-variant">
        <div className="max-w-6xl mx-auto flex flex-col gap-10">

          <div className="flex flex-col gap-3 text-center">
            <div className="inline-flex items-center justify-center gap-2 mx-auto rounded-full border border-outline-variant bg-surface px-3.5 py-1.5 shadow-elevation-1 mb-1">
              <Smartphone className="h-3.5 w-3.5 text-primary" />
              <span className="text-label-sm font-medium text-on-surface-variant">Android Setup — Zaroori Tools</span>
            </div>
            <h2 className="font-brand text-headline-md font-semibold text-on-surface">
              Pehle ye tools download karo
            </h2>
            <p className="text-body-lg text-on-surface-variant max-w-2xl mx-auto">
              Facebook bot chalane ke liye Cookies ya Appstate chahiye. Niche diye tools se easily nikal sakte ho.
            </p>
          </div>

          {/* 3 Tool Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">

            {/* Mises Browser */}
            <div className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 shadow-elevation-1">
              <div className="flex items-center gap-3">
                <AppLogo src="/app-icons/mises.png" alt="Mises Browser" fallbackLetter="M" bg="rgba(26,115,232,0.12)" color="#1A73E8" />
                <div>
                  <p className="text-title-sm font-bold text-on-surface">Mises Browser</p>
                  <p className="text-label-xs text-on-surface-variant">Chrome extensions support karta hai</p>
                </div>
              </div>
              <p className="text-body-sm text-on-surface-variant leading-relaxed">
                Android par Chrome extensions run karne ke liye best browser. Isme Cookie-Editor aur c3c dono install ho jaate hain.
              </p>
              <div className="flex flex-col gap-1.5 mt-auto">
                <span className="text-label-xs font-semibold text-on-surface-variant uppercase tracking-wide">Used for</span>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-[#0084FF]/10 text-[#0084FF] px-2 py-0.5 text-label-xs font-medium">Cookies</span>
                  <span className="rounded-full bg-[#0866FF]/10 text-[#0866FF] px-2 py-0.5 text-label-xs font-medium">Appstate</span>
                </div>
              </div>
              <a href="https://play.google.com/store/apps/details?id=site.mises.browser_stable" target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl bg-[#1A73E8] px-4 py-2.5 text-label-md font-semibold text-white hover:bg-[#1557b0] transition-colors">
                <Download className="h-4 w-4" />Play Store se Download
              </a>
            </div>

            {/* MonoKit Toolkit Pro */}
            <div className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 shadow-elevation-1">
              <div className="flex items-center gap-3">
                <AppLogo src="/app-icons/mono.png" alt="Monokaitoolkit Pro" fallbackLetter="M" bg="rgba(255,107,53,0.12)" color="#FF6B35" />
                <div>
                  <p className="text-title-sm font-bold text-on-surface">Monokaitoolkit Pro</p>
                  <p className="text-label-xs text-on-surface-variant">Cookie extractor for Android</p>
                </div>
              </div>
              <p className="text-body-sm text-on-surface-variant leading-relaxed">
                Monokaitoolkit Pro — Android par Facebook cookies directly extract karne ka dedicated tool. Bina kisi browser extension ke turant cookies nikal lo.
              </p>
              <div className="flex flex-col gap-1.5 mt-auto">
                <span className="text-label-xs font-semibold text-on-surface-variant uppercase tracking-wide">Used for</span>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-[#0084FF]/10 text-[#0084FF] px-2 py-0.5 text-label-xs font-medium">Cookies</span>
                </div>
              </div>
              <a href="https://play.google.com/store/apps/details?id=com.monokaitoolkit.pro" target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl bg-[#FF6B35] px-4 py-2.5 text-label-md font-semibold text-white hover:bg-[#e55a25] transition-colors">
                <Download className="h-4 w-4" />Play Store se Download Karo
              </a>
            </div>

            {/* c3c FBState */}
            <div className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 shadow-elevation-1">
              <div className="flex items-center gap-3">
                <AppLogo src="/app-icons/c3c.png" alt="C3C FBState" fallbackLetter="C" bg="rgba(155,89,182,0.12)" color="#9B59B6" />
                <div>
                  <p className="text-title-sm font-bold text-on-surface">C3C FBState Utility</p>
                  <p className="text-label-xs text-on-surface-variant">Appstate extractor extension</p>
                </div>
              </div>
              <p className="text-body-sm text-on-surface-variant leading-relaxed">
                Mises Browser mein install hone wala Chrome extension — facebook.com par jaake ek click mein appstate JSON nikal lo. Chrome Web Store se directly install hota hai.
              </p>
              <div className="flex flex-col gap-1.5 mt-auto">
                <span className="text-label-xs font-semibold text-on-surface-variant uppercase tracking-wide">Used for</span>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-[#0866FF]/10 text-[#0866FF] px-2 py-0.5 text-label-xs font-medium">Appstate</span>
                </div>
              </div>
              <a href="https://chromewebstore.google.com/detail/c3c-fbstate-utility/nlgehefndkobdignlfhapfpggielmdph" target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl bg-[#9B59B6] px-4 py-2.5 text-label-md font-semibold text-white hover:bg-[#8243a0] transition-colors">
                <ExternalLink className="h-4 w-4" />Chrome Web Store se Install Karo
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* STEP-BY-STEP METHODS                                              */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-24 px-6">
        <div className="max-w-4xl mx-auto flex flex-col gap-10">
          <div className="flex flex-col gap-3 text-center">
            <div className="inline-flex items-center justify-center gap-2 mx-auto rounded-full border border-outline-variant bg-surface px-3.5 py-1.5 shadow-elevation-1 mb-1">
              <Shield className="h-3.5 w-3.5 text-primary" />
              <span className="text-label-sm font-medium text-on-surface-variant">Step-by-Step Login Guide</span>
            </div>
            <h2 className="font-brand text-headline-md font-semibold text-on-surface">
              Facebook bot connect karne ke 2 tarike
            </h2>
            <p className="text-body-lg text-on-surface-variant max-w-xl mx-auto">
              Dono methods mein se koi bhi use karo — bot dono ko auto-detect kar leta hai.
            </p>
          </div>

          <div className="flex flex-col gap-5">

            {/* Method A — Cookies via Mises Browser */}
            <MethodCard
              icon={Cookie}
              title="Method A — Cookies"
              subtitle="Mises Browser + Cookie-Editor extension"
              badge="Recommended"
              badgeColor="bg-success/10 text-success"
              accentColor="#0084FF"
              steps={[
                { num: '1', text: 'Play Store se Mises Browser download karo (link upar diya hai).' },
                { num: '2', text: 'Mises Browser mein "chrome.google.com/webstore" open karo — "Cookie-Editor" extension search karo aur install karo.' },
                { num: '3', text: 'facebook.com par apna bot account se login karo.' },
                { num: '4', text: 'Cookie-Editor extension icon dabo → "Export" → "Export as JSON" select karo.' },
                { num: '5', text: 'Poora JSON copy karo aur Pika-Bot dashboard mein "Create New Bot" → "Cookies" field mein paste karo.' },
              ]}
              tip='Cookies JSON ek array hota hai jo [ { "name": "c_user", ... } ] format mein hota hai. Poora array copy karo, sirf ek cookie nahi.'
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <DownloadBtn href="https://play.google.com/store/apps/details?id=site.mises.browser_stable" label="Mises Browser" sub="Play Store — Android" color="#1A73E8" />
                <DownloadBtn href="https://chrome.google.com/webstore/detail/cookie-editor/hlkenndednhfkekhgcdicdfddnkalmdm" label="Cookie-Editor" sub="Chrome Web Store" color="#0084FF" />
              </div>
            </MethodCard>

            {/* Method B — Appstate via c3c */}
            <MethodCard
              icon={FileJson}
              title="Method B — Appstate (c3c)"
              subtitle="Mises Browser + C3C FBState Utility extension"
              accentColor="#0866FF"
              steps={[
                { num: '1', text: 'Niche diye link se Play Store par jao aur Mises Browser install karo.' },
                { num: '2', text: 'Mises Browser kholo → "C3C FBState Utility" Chrome Web Store link open karo → "Add to Mises" dabo — extension install ho jaayega.' },
                { num: '3', text: 'Mises Browser mein facebook.com kholo aur apne bot account se login karo.' },
                { num: '4', text: 'Top-right mein C3C extension icon dabo → "Get AppState" ya "Copy State" button dabo.' },
                { num: '5', text: 'Copy hua JSON Pika-Bot dashboard mein "Create New Bot" → "Appstate" field mein paste karo.' },
              ]}
              tip='Appstate JSON mein c_user, xs, datr jaise keys hoti hain. Ye session ka full authentication data hota hai — kisi ke saath share mat karo.'
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <DownloadBtn href="https://play.google.com/store/apps/details?id=site.mises.browser_stable" label="Mises Browser" sub="Play Store — Android" color="#1A73E8" />
                <DownloadBtn href="https://chromewebstore.google.com/detail/c3c-fbstate-utility/nlgehefndkobdignlfhapfpggielmdph" label="C3C FBState Utility" sub="Chrome Web Store — Direct" color="#0866FF" />
              </div>
            </MethodCard>

            {/* Method C — Monokaitoolkit Pro */}
            <MethodCard
              icon={Smartphone}
              title="Method C — Monokaitoolkit Pro"
              subtitle="Direct Android app — bina browser ke cookies nikalo"
              badge="Android Only"
              badgeColor="bg-warning/10 text-warning"
              accentColor="#FF6B35"
              steps={[
                { num: '1', text: 'Niche diye Play Store link se Monokaitoolkit Pro install karo — ye direct app link hai.' },
                { num: '2', text: 'App kholo → Facebook section mein jao.' },
                { num: '3', text: 'Bot wale Facebook account se app mein login karo.' },
                { num: '4', text: '"Extract Cookies" ya "Get Cookies" option dabo — app apne aap cookies JSON generate kar dega.' },
                { num: '5', text: 'Generated JSON copy karo aur Pika-Bot dashboard mein "Create New Bot" → "Cookies" field mein paste karo.' },
              ]}
              tip='Monokaitoolkit Pro directly Facebook session se cookies read karta hai — Mises Browser ya kisi extension ki zarurat nahi. Sirf app install karo aur login karo.'
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <DownloadBtn href="https://play.google.com/store/apps/details?id=com.monokaitoolkit.pro" label="Monokaitoolkit Pro" sub="Play Store — Direct Link" color="#FF6B35" />
              </div>
            </MethodCard>
          </div>

          {/* Auto-detect note */}
          <div className="rounded-2xl border border-outline-variant bg-surface p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-container text-on-primary-container">
              <CheckCircle className="h-5 w-5" />
            </span>
            <div>
              <p className="text-title-sm font-semibold text-on-surface">Dono formats auto-detect hote hain</p>
              <p className="text-body-sm text-on-surface-variant mt-0.5">
                Pika-Bot khud samajh jaata hai ke tune Cookies paste kiye hain ya Appstate — alag se select karne ki zarurat nahi.
                E2EE (end-to-end encrypted) messaging dono mein kaam karti hai.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* FEATURES                                                           */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-24 px-6 bg-surface-container-low border-y border-outline-variant">
        <div className="max-w-6xl mx-auto flex flex-col gap-14">
          <div className="flex flex-col gap-3 text-center">
            <h2 className="font-brand text-headline-md font-semibold text-on-surface">
              Everything you need to run bots at scale
            </h2>
            <p className="text-body-lg text-on-surface-variant max-w-xl mx-auto">
              Ek framework — har bada platform, bina compromise ke.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {FEATURES.map((f) => (
              <div key={f.title} className="flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-6 shadow-elevation-1 hover:shadow-elevation-2 transition-shadow duration-medium-1">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-container text-on-primary-container">
                  <f.Icon className="h-5 w-5" />
                </span>
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-title-md font-semibold text-on-surface">{f.title}</h3>
                  <p className="text-body-sm text-on-surface-variant leading-relaxed">{f.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* QUICK SETUP — 3 STEPS                                             */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-24 px-6">
        <div className="max-w-4xl mx-auto flex flex-col gap-10">
          <div className="flex flex-col gap-3 text-center">
            <div className="inline-flex items-center justify-center gap-2 mx-auto rounded-full border border-outline-variant bg-surface px-3.5 py-1.5 shadow-elevation-1 mb-1">
              <Terminal className="h-3.5 w-3.5 text-primary" />
              <span className="text-label-sm font-medium text-on-surface-variant">Quick Setup</span>
            </div>
            <h2 className="font-brand text-headline-md font-semibold text-on-surface">Sirf 3 steps mein bot live</h2>
            <p className="text-body-lg text-on-surface-variant max-w-xl mx-auto">Account banao, credentials paste karo, aur bot turant live.</p>
          </div>

          <div className="flex flex-col gap-4">
            {[
              { step: '1', title: 'Account Create Karo', desc: 'Sign up karo — free hai, koi credit card nahi. Dashboard access turant milta hai.', link: !isAuthenticated ? { label: 'Sign Up Free', to: ROUTES.SIGNUP } : null },
              { step: '2', title: 'Cookies ya Appstate Nikalo', desc: 'Upar diye guide se apne Facebook bot account ki cookies ya appstate JSON nikalo.', link: null },
              { step: '3', title: 'Bot Create Karo aur Start Karo', desc: '"Create New Bot" dabao → platform choose karo → credentials paste karo → Save. Bot turant online ho jaayega.', link: isAuthenticated ? { label: 'Create New Bot', to: ROUTES.DASHBOARD.ROOT } : null },
            ].map((item) => (
              <div key={item.step} className="flex items-start gap-5 rounded-2xl border border-outline-variant bg-surface p-5 shadow-elevation-1">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-on-primary text-title-md font-bold">{item.step}</span>
                <div className="flex flex-col gap-1 flex-1 min-w-0">
                  <p className="text-title-sm font-semibold text-on-surface">{item.title}</p>
                  <p className="text-body-sm text-on-surface-variant leading-relaxed">{item.desc}</p>
                  {item.link && (
                    <Link to={item.link.to} className="mt-2 inline-flex items-center gap-1 text-label-sm font-medium text-primary hover:underline">
                      {item.link.label}<ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
                <CheckCircle className="hidden sm:flex h-5 w-5 shrink-0 text-success/60 mt-0.5" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* CONTACT DEVELOPER                                                  */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-20 px-6 bg-surface-container-low border-t border-outline-variant">
        <div className="max-w-4xl mx-auto">
          <div className="rounded-3xl border border-outline-variant bg-surface shadow-elevation-2 overflow-hidden">
            <div className="h-1.5 bg-gradient-to-r from-[#26A5E4] via-primary to-[#26A5E4]" />
            <div className="flex flex-col md:flex-row items-center gap-8 p-8 md:p-10">

              {/* Dev info */}
              <div className="flex flex-col items-center gap-4 text-center md:text-left md:items-start shrink-0">
                <div className="relative w-20 h-20">
                  <div className="absolute inset-0 rounded-full bg-primary/20 blur-md scale-110" />
                  <img src="/prince-malhotra.jpg" alt="Prince Malhotra" className="relative w-full h-full rounded-full object-cover object-top ring-[3px] ring-primary/60" />
                </div>
                <div>
                  <p className="text-title-md font-bold text-on-surface">Prince Malhotra</p>
                  <p className="text-body-sm text-on-surface-variant">Creator & Lead Developer</p>
                  <p className="text-body-sm text-on-surface-variant">Pika-Bot Framework</p>
                </div>
              </div>

              <div className="hidden md:block w-px self-stretch bg-outline-variant" />
              <div className="block md:hidden w-full h-px bg-outline-variant" />

              {/* Contact */}
              <div className="flex flex-col gap-5 flex-1 min-w-0">
                <div>
                  <h3 className="text-headline-sm font-semibold text-on-surface">Koi problem? Developer se seedha baat karo</h3>
                  <p className="mt-1 text-body-md text-on-surface-variant leading-relaxed">
                    Bot setup mein dikkat, koi bug, ya naya feature suggestion? Telegram par directly message karo — Prince khud reply karte hain.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <a href="https://t.me/DevPrince7295" target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#26A5E4] px-5 py-3 text-label-lg font-semibold text-white shadow-elevation-1 hover:bg-[#1a96d5] transition-colors">
                    <TelegramIcon className="h-5 w-5" />Telegram par Message Karo<ExternalLink className="h-3.5 w-3.5 opacity-70" />
                  </a>
                  <div className="inline-flex items-center justify-center gap-2 rounded-xl border border-outline-variant bg-surface-container px-5 py-3 text-label-md text-on-surface-variant">
                    <span className="font-mono text-on-surface">@DevPrince7295</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {['Bot Setup Help', 'Cookies/Appstate Issue', 'Bug Reports', 'Feature Requests', 'E2EE Problems', 'Custom Commands'].map((tag) => (
                    <span key={tag} className="rounded-full border border-outline-variant bg-surface-container-low px-2.5 py-1 text-label-xs font-medium text-on-surface-variant">{tag}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* BOTTOM CTA                                                         */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <section className="py-20 px-6">
        <div className="max-w-2xl mx-auto flex flex-col items-center gap-6 text-center">
          <h2 className="font-brand text-headline-md font-semibold text-on-surface">Ready to deploy your first bot?</h2>
          <p className="text-body-lg text-on-surface-variant">Account banao aur minutes mein multi-platform bot live karo.</p>
          <div className="flex flex-wrap gap-3 justify-center">
            {isAuthenticated ? (
              <Button as={Link} to={ROUTES.DASHBOARD.ROOT} variant="filled" color="primary" size="lg" leftIcon={<LayoutDashboard className="h-4 w-4" />}>Go to Dashboard</Button>
            ) : (
              <>
                <Button as={Link} to={ROUTES.SIGNUP} variant="filled" color="primary" size="lg" leftIcon={<ArrowRight className="h-4 w-4" />}>Create Free Account</Button>
                <a href="https://t.me/DevPrince7295" target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-outline-variant bg-surface px-5 py-3 text-label-lg font-medium text-on-surface shadow-elevation-1 hover:shadow-elevation-2 transition-shadow">
                  <TelegramIcon className="h-4 w-4 text-[#26A5E4]" />Need Help? Contact Dev
                </a>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* FOOTER                                                             */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <footer className="border-t border-outline-variant bg-surface-container-low px-6 py-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-body-sm text-on-surface-variant">
            © {new Date().getFullYear()} Pika-Bot · Developed by <span className="font-semibold text-on-surface">Prince Malhotra</span>
          </p>
          <div className="flex items-center gap-4">
            <a href="https://t.me/DevPrince7295" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-body-sm text-on-surface-variant hover:text-[#26A5E4] transition-colors">
              <TelegramIcon className="h-4 w-4" /><span>t.me/DevPrince7295</span>
            </a>
            <span className="text-outline-variant">·</span>
            <span className="inline-flex items-center gap-1.5 text-body-sm text-on-surface-variant">
              <MessageCircle className="h-3.5 w-3.5" />Support via Telegram
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}
