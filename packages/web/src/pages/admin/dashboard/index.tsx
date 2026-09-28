import { Helmet } from '@dr.pogodin/react-helmet'
import React from 'react'
import { Users, Bot, ShieldCheck, Ban, TrendingUp, Activity } from 'lucide-react'
import { PLATFORM_LABELS } from '@/constants/platform.constants'
import Badge from '@/components/ui/data-display/Badge'
import { useAdminBots } from '@/features/admin/hooks/useAdminBots'
import { useAdminUsers } from '@/features/admin/hooks/useAdminUsers'

function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  bg,
  iconColor,
}: {
  label: string
  value: string
  sub?: string
  icon: React.ComponentType<{ className?: string }>
  bg: string
  iconColor: string
}) {
  return (
    <div className={`rounded-2xl p-5 flex flex-col gap-4 shadow-sm border border-white/10 ${bg}`}>
      <div className="flex items-start justify-between">
        <div className={`h-11 w-11 rounded-xl flex items-center justify-center bg-white/20 ${iconColor}`}>
          <Icon className="h-5 w-5" />
        </div>
        <TrendingUp className="h-4 w-4 text-white/40" />
      </div>
      <div>
        <p className="text-3xl font-bold text-white tracking-tight">{value}</p>
        <p className="text-label-md font-medium text-white/80 mt-0.5">{label}</p>
        {sub && <p className="text-label-sm text-white/55 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

const PLATFORM_COLORS: Record<string, string> = {
  discord: 'bg-[#5865F2]/10 text-[#5865F2] border-[#5865F2]/20',
  telegram: 'bg-[#26A5E4]/10 text-[#26A5E4] border-[#26A5E4]/20',
  'facebook-page': 'bg-[#1877F2]/10 text-[#1877F2] border-[#1877F2]/20',
  'facebook-messenger': 'bg-[#0084FF]/10 text-[#0084FF] border-[#0084FF]/20',
}

const PLATFORM_DOT: Record<string, string> = {
  discord: 'bg-[#5865F2]',
  telegram: 'bg-[#26A5E4]',
  'facebook-page': 'bg-[#1877F2]',
  'facebook-messenger': 'bg-[#0084FF]',
}

export default function AdminDashboardPage() {
  const { users, stats: userStats, isLoading: isUsersLoading } = useAdminUsers(1, 6)
  const { stats: botStats, isLoading: isBotsLoading } = useAdminBots(1, 1)

  const totalUsers = userStats?.totalUsers ?? 0
  const adminCount = userStats?.adminCount ?? 0
  const bannedCount = userStats?.bannedCount ?? 0
  const activeBots = botStats?.activeBots ?? 0
  const totalBots = botStats?.totalBots ?? 0
  const platformDist = botStats?.platformDist ?? {}

  const allPlatforms = ['discord', 'telegram', 'facebook-page', 'facebook-messenger']

  return (
    <div className="flex flex-col gap-6">
      <Helmet>
        <title>Admin Overview · Pika-Bot</title>
      </Helmet>

      {/* Page Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-headline-sm font-bold text-on-surface">Platform Overview</h1>
          <p className="mt-1 text-body-md text-on-surface-variant">
            Real-time platform health aur activity ek jagah pe.
          </p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-tertiary/10 border border-tertiary/20">
          <Activity className="h-3.5 w-3.5 text-tertiary" />
          <span className="text-label-sm font-medium text-tertiary">Live</span>
        </div>
      </div>

      {/* Stat cards grid */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Registered Users"
          value={isUsersLoading ? '—' : String(totalUsers)}
          sub="Total accounts"
          icon={Users}
          bg="bg-gradient-to-br from-primary to-primary/80"
          iconColor="text-white"
        />
        <StatCard
          label="Active Bots"
          value={isBotsLoading ? '—' : String(activeBots)}
          sub={`${totalBots} total sessions`}
          icon={Bot}
          bg="bg-gradient-to-br from-tertiary to-tertiary/80"
          iconColor="text-white"
        />
        <StatCard
          label="Admin Accounts"
          value={isUsersLoading ? '—' : String(adminCount)}
          sub="With admin role"
          icon={ShieldCheck}
          bg="bg-gradient-to-br from-secondary to-secondary/80"
          iconColor="text-white"
        />
        <StatCard
          label="Banned Accounts"
          value={isUsersLoading ? '—' : String(bannedCount)}
          sub="Suspended users"
          icon={Ban}
          bg="bg-gradient-to-br from-error to-error/80"
          iconColor="text-white"
        />
      </div>

      {/* Detail cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

        {/* Platform Distribution */}
        <div className="rounded-2xl bg-surface border border-outline-variant shadow-elevation-1 overflow-hidden">
          <div className="px-5 pt-5 pb-4 border-b border-outline-variant/50">
            <h2 className="text-title-md font-semibold text-on-surface">Platform Distribution</h2>
            <p className="text-body-sm text-on-surface-variant mt-0.5">
              Har platform pe kitne bot sessions hain
            </p>
          </div>
          <div className="p-5 flex flex-col gap-3">
            {isBotsLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-14 rounded-xl bg-surface-container animate-pulse" />
              ))
            ) : (
              allPlatforms.map((platform) => {
                const count = (platformDist as Record<string, number>)[platform] ?? 0
                const running = botStats?.platformActiveDist?.[platform] ?? 0
                const colorClass = PLATFORM_COLORS[platform] ?? 'bg-surface-container text-on-surface border-outline-variant'
                const dotClass = PLATFORM_DOT[platform] ?? 'bg-on-surface'
                return (
                  <div
                    key={platform}
                    className={`flex items-center justify-between px-4 py-3 rounded-xl border ${colorClass}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
                      <span className="text-label-lg font-semibold">
                        {PLATFORM_LABELS[platform] ?? platform}
                      </span>
                    </div>
                    <div className="text-right">
                      <p className="text-label-lg font-bold">
                        {count} <span className="font-normal text-label-sm opacity-70">session{count !== 1 ? 's' : ''}</span>
                      </p>
                      <p className="text-label-xs opacity-70">{running} running</p>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* Recent Registrations */}
        <div className="rounded-2xl bg-surface border border-outline-variant shadow-elevation-1 overflow-hidden">
          <div className="px-5 pt-5 pb-4 border-b border-outline-variant/50">
            <h2 className="text-title-md font-semibold text-on-surface">Recent Registrations</h2>
            <p className="text-body-sm text-on-surface-variant mt-0.5">
              Last registered accounts
            </p>
          </div>
          <div className="divide-y divide-outline-variant/40">
            {isUsersLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="px-5 py-3.5">
                  <div className="h-4 w-2/3 bg-surface-container animate-pulse rounded-lg mb-1.5" />
                  <div className="h-3 w-1/2 bg-surface-container animate-pulse rounded-lg" />
                </div>
              ))
            ) : users.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Users className="h-8 w-8 text-on-surface-variant/40 mx-auto mb-2" />
                <p className="text-body-sm text-on-surface-variant">Abhi koi user registered nahi hai.</p>
              </div>
            ) : (
              users.slice(0, 6).map((u) => (
                <div key={u.id} className="flex items-center justify-between px-5 py-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-8 w-8 shrink-0 rounded-full bg-primary/10 flex items-center justify-center">
                      <span className="text-label-md font-bold text-primary">
                        {(u.name?.[0] ?? '?').toUpperCase()}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-label-md font-semibold text-on-surface truncate">{u.name}</p>
                      <p className="text-label-sm text-on-surface-variant truncate">{u.email}</p>
                    </div>
                  </div>
                  <Badge
                    variant="tonal"
                    color={u.role === 'admin' ? 'primary' : 'default'}
                    size="sm"
                    pill
                    className="ml-3 shrink-0"
                  >
                    {u.role ?? 'user'}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>

      </div>
    </div>
  )
}
