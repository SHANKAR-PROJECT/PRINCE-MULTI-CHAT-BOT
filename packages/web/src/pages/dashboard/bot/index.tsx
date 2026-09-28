import React, { useState, useEffect, useRef } from 'react'
import { Terminal, Clock, Layers, Hash, Users, Activity, Play, RotateCcw, Square } from 'lucide-react'
import _AnsiLib from 'ansi-to-react'
import Card from '@/components/ui/data-display/Card'
import ScrollArea from '@/components/ui/data-display/ScrollArea'
import Status from '@/components/ui/data-display/Status'
import Stat from '@/components/ui/data-display/Stat'
import { cn } from '@/utils/cn.util'
import Button from '@/components/ui/buttons/Button'
import { getPlatformLabel } from '@/utils/bot.util'
import { useBotContext } from '@/features/users/components/DashboardBotLayout'
import { useBotLogs } from '@/features/users/hooks/useBotLogs'
import { botService } from '@/features/users/services/bot.service'

// ansi-to-react has a dual CJS/ESM export — handle both module shapes
const Ansi = (
  (_AnsiLib as unknown as { default: React.FC<{ children: string; className?: string }> }).default ??
  (_AnsiLib as unknown as React.FC<{ children: string; className?: string }>)
)

// ── Strip ANSI escape codes ────────────────────────────────────────────────────
function stripAnsi(str: string): string {
  // eslint-disable-next-line no-control-regex
  return str.replace(/\x1B\[[0-9;]*m/g, '')
}

// ── Log line parser ────────────────────────────────────────────────────────────
interface ParsedLog {
  time: string
  level: 'info' | 'warn' | 'error' | 'verbose' | 'debug' | 'raw'
  platform: string | null
  thread: string | null
  sender: string | null
  message: string
  raw: string
}

function to12Hour(timeStr: string): string {
  // timeStr is HH:mm:ss (24h)
  const [hh, mm, ss] = timeStr.split(':')
  const h = parseInt(hh ?? '0', 10)
  const ampm = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${mm}:${ss} ${ampm}`
}

function parseLogLine(line: string): ParsedLog {
  const clean = stripAnsi(line).trim()

  // Match: YYYY-MM-DD HH:mm:ss level: rest
  const baseMatch = clean.match(
    /^(\d{4}-\d{2}-\d{2} )(\d{2}:\d{2}:\d{2})\s+(error|warn|info|verbose|debug):\s*(.*)$/,
  )
  if (!baseMatch) {
    return { time: '', level: 'raw', platform: null, thread: null, sender: null, message: clean, raw: line }
  }

  const time = to12Hour(baseMatch[2]!) // convert to 12-hour format
  const level = baseMatch[3] as ParsedLog['level']
  const rest = baseMatch[4]!

  // Match platform tag like [facebook-messenger] or [database] at the start
  const platformMatch = rest.match(/^\[([^\]]+)\]\s*(.*)$/)
  if (!platformMatch) {
    return { time, level, platform: null, thread: null, sender: null, message: rest, raw: line }
  }

  const platform = platformMatch[1]!
  const afterPlatform = platformMatch[2]!

  // Match: threadName | senderName: message
  const chatMatch = afterPlatform.match(/^(.+?)\s*\|\s*(.+?):\s(.*)$/)
  if (chatMatch) {
    return {
      time,
      level,
      platform,
      thread: chatMatch[1]!.trim(),
      sender: chatMatch[2]!.trim(),
      message: chatMatch[3]!,
      raw: line,
    }
  }

  return { time, level, platform, thread: null, sender: null, message: afterPlatform, raw: line }
}

// ── Level styling ──────────────────────────────────────────────────────────────
const LEVEL_STYLE: Record<string, { bg: string; text: string; label: string }> = {
  info:    { bg: 'bg-emerald-500/20', text: 'text-emerald-300',  label: 'INFO'    },
  warn:    { bg: 'bg-amber-500/20',   text: 'text-amber-300',    label: 'WARN'    },
  error:   { bg: 'bg-red-500/20',     text: 'text-red-400',      label: 'ERROR'   },
  verbose: { bg: 'bg-cyan-500/20',    text: 'text-cyan-300',     label: 'VERBOSE' },
  debug:   { bg: 'bg-blue-500/20',    text: 'text-blue-300',     label: 'DEBUG'   },
}

const PLATFORM_COLOR: Record<string, { bg: string; text: string }> = {
  'facebook-messenger': { bg: 'bg-blue-600/25',   text: 'text-blue-300'   },
  'facebook-page':      { bg: 'bg-blue-700/25',   text: 'text-blue-200'   },
  telegram:             { bg: 'bg-sky-500/25',     text: 'text-sky-300'    },
  discord:              { bg: 'bg-indigo-500/25',  text: 'text-indigo-300' },
  database:             { bg: 'bg-purple-500/25',  text: 'text-purple-300' },
}

function platformStyle(p: string) {
  return PLATFORM_COLOR[p] ?? { bg: 'bg-gray-600/25', text: 'text-gray-300' }
}

// ── Rich log line renderer ────────────────────────────────────────────────────
function LogLine({ parsed }: { parsed: ParsedLog }) {
  if (parsed.level === 'raw') {
    // Use ansi-to-react to preserve the original ANSI colors (e.g. FCA-PRINCE banner art)
    return (
      <Ansi className="font-mono text-xs leading-relaxed break-all whitespace-pre-wrap block">
        {parsed.raw}
      </Ansi>
    )
  }

  const lvlStyle = LEVEL_STYLE[parsed.level] ?? { bg: 'bg-gray-600/20', text: 'text-gray-300', label: parsed.level.toUpperCase() }
  const pStyle = parsed.platform ? platformStyle(parsed.platform) : null

  return (
    <div className="flex flex-wrap items-baseline gap-1.5 py-0.5 font-mono text-xs leading-relaxed">
      {/* Time */}
      {parsed.time && (
        <span className="shrink-0 rounded px-1.5 py-0.5 bg-slate-800 text-slate-400 text-[10px] tabular-nums">
          {parsed.time}
        </span>
      )}

      {/* Level */}
      <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide', lvlStyle.bg, lvlStyle.text)}>
        {lvlStyle.label}
      </span>

      {/* Platform */}
      {parsed.platform && pStyle && (
        <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px]', pStyle.bg, pStyle.text)}>
          {parsed.platform}
        </span>
      )}

      {/* Thread | Sender */}
      {parsed.thread && (
        <>
          <span className="shrink-0 rounded px-1.5 py-0.5 bg-teal-500/20 text-teal-300 text-[10px]">
            {parsed.thread}
          </span>
          <span className="shrink-0 text-gray-600 text-[10px]">│</span>
        </>
      )}
      {parsed.sender && (
        <span className="shrink-0 rounded px-1.5 py-0.5 bg-violet-500/20 text-violet-300 text-[10px] font-semibold">
          {parsed.sender}
        </span>
      )}
      {(parsed.thread || parsed.sender) && (
        <span className="shrink-0 text-gray-600 text-[10px]">:</span>
      )}

      {/* Message */}
      <span className={cn('break-all', lvlStyle.text, parsed.level === 'info' && !parsed.thread ? 'text-gray-200' : '')}>
        {parsed.message}
      </span>
    </div>
  )
}

// ── Uptime ticker ─────────────────────────────────────────────────────────────
function UptimeDisplay({ startedAt }: { startedAt: number }) {
  const [uptime, setUptime] = useState('')

  useEffect(() => {
    const tick = () => {
      const diff = Math.floor((Date.now() - startedAt) / 1000)
      const h = Math.floor(diff / 3600)
      const m = Math.floor((diff % 3600) / 60)
      const s = diff % 60
      setUptime(`${h}h ${m}m ${s}s`)
    }
    tick()
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [startedAt])

  return <>{uptime}</>
}

// ── Traffic-light cluster ──────────────────────────────────────────────────────
function TrafficLights() {
  return (
    <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
      <span className="h-3 w-3 rounded-full bg-[#FF5F57]" />
      <span className="h-3 w-3 rounded-full bg-[#FEBC2E]" />
      <span className="h-3 w-3 rounded-full bg-[#28C840]" />
    </div>
  )
}

// ── Sidebar metric card ────────────────────────────────────────────────────────
function InfoCard({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode
  label: string
  children: React.ReactNode
}) {
  return (
    <Card.Root padding="sm" shadowElevation={1}>
      <div className="flex items-center gap-4">
        <div className="text-on-surface-variant p-2 shrink-0 [&>svg]:h-[18px] [&>svg]:w-[18px]">
          {icon}
        </div>
        <Stat.Root size="sm" className="flex-1 min-w-0 overflow-hidden">
          <Stat.Label>{label}</Stat.Label>
          {children}
        </Stat.Root>
      </div>
    </Card.Root>
  )
}

/**
 * Console Page — /dashboard/bot?id=xxx
 * Handles real-time logs and bot lifecycle commands.
 */
export default function BotConsolePage() {
  const { bot, isActive, startedAt, id } = useBotContext()
  const sessionKey = bot
    ? `${bot.userId}:${bot.platformId}:${bot.sessionId}`
    : undefined
  const { logs, clearLogs } = useBotLogs(sessionKey)

  const bottomRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = bottomRef.current
    if (!el) return
    el.parentElement?.scrollTo({
      top: el.parentElement.scrollHeight,
      behavior: 'smooth',
    })
  }, [logs])

  const parsedLogs = logs.map(parseLogLine)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h2 className="text-headline-sm font-semibold text-on-surface leading-none">
            {bot.nickname}
          </h2>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
          <Button
            variant="filled"
            color="success"
            onClick={() => void botService.startBot(id)}
            disabled={isActive}
            leftIcon={<Play className="h-4 w-4 shrink-0 fill-current" />}
            className="w-full justify-center"
          >
            Start
          </Button>
          <Button
            color="primary"
            onClick={() => {
              clearLogs()
              void botService.restartBot(id)
            }}
            disabled={!isActive}
            leftIcon={<RotateCcw className="h-4 w-4 shrink-0" />}
            className="w-full justify-center"
          >
            Restart
          </Button>
          <Button
            onClick={() => {
              clearLogs()
              void botService.stopBot(id)
            }}
            disabled={!isActive}
            leftIcon={<Square className="h-4 w-4 shrink-0 fill-current" />}
            className="!bg-[rgb(var(--light-color-error))] !text-[rgb(var(--light-color-surface))] w-full justify-center"
          >
            Stop
          </Button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <div className="w-full lg:flex-1 min-w-0 rounded-lg overflow-hidden">
          {/* Terminal chrome bar */}
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#0d0d0d] border-b border-gray-800">
            <div className="flex items-center gap-3">
              <TrafficLights />
              <div className="flex items-center gap-2 min-w-0">
                <Terminal className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span className="text-label-sm text-gray-400 font-mono truncate">
                  {bot.nickname} — live feed
                </span>
              </div>
            </div>
            <span className="text-[10px] text-gray-600 font-mono shrink-0">
              Prince Malhotra · PIKA BOT
            </span>
          </div>

          <ScrollArea.Root className="bg-[#0d0d0d]" style={{ height: '26rem' }}>
            <ScrollArea.Viewport className="p-3 flex flex-col gap-0">
              {parsedLogs.length === 0 ? (
                <p className="text-body-sm text-gray-600 italic">
                  Waiting for log entries…
                </p>
              ) : (
                parsedLogs.map((parsed, i) => (
                  <LogLine key={i} parsed={parsed} />
                ))
              )}
              <div ref={bottomRef} />
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </div>

        <div className="w-full lg:w-60 shrink-0 grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-col gap-4">
          <InfoCard icon={<Activity />} label="Status">
            <Status.Root
              as="div"
              colorPalette={isActive ? 'success' : 'error'}
              size="sm"
            >
              <Status.Indicator
                colorPalette={isActive ? 'success' : 'error'}
                size="sm"
                pulse={isActive}
              />
              {isActive ? 'Online' : 'Offline'}
            </Status.Root>
          </InfoCard>

          <InfoCard icon={<Clock />} label="Uptime">
            <Stat.ValueText
              as="div"
              className={cn('truncate', !isActive && 'text-on-surface-variant')}
            >
              {isActive && startedAt ? (
                <UptimeDisplay startedAt={startedAt} />
              ) : (
                'Offline'
              )}
            </Stat.ValueText>
          </InfoCard>

          <InfoCard icon={<Layers />} label="Platform">
            <Stat.ValueText as="div" className="truncate">
              {getPlatformLabel(bot.platform)}
            </Stat.ValueText>
          </InfoCard>

          <InfoCard icon={<Hash />} label="Prefix">
            <Stat.ValueText as="div" className="truncate font-mono">
              {bot.prefix}
            </Stat.ValueText>
          </InfoCard>

          <InfoCard icon={<Users />} label="Bot Admins">
            <Stat.ValueText as="div" className="truncate">
              {bot.admins.length === 0 ? '—' : String(bot.admins.length)}
            </Stat.ValueText>
          </InfoCard>
        </div>
      </div>
    </div>
  )
}
