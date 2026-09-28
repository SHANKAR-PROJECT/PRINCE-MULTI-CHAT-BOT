/**
 * E2EE Convo Page
 *
 * Web UI for running a Facebook Messenger loop-message job.
 * Streams live logs from the backend via Socket.IO.
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { Helmet } from '@dr.pogodin/react-helmet'
import {
  Lock,
  Play,
  Square,
  Trash2,
  MessageSquare,
  User,
  Hash,
  Clock,
  RefreshCw,
  Infinity,
  Save,
  CheckCircle2,
} from 'lucide-react'
import Button from '@/components/ui/buttons/Button'
import Card from '@/components/ui/data-display/Card'
import Alert from '@/components/ui/feedback/Alert'
import Badge from '@/components/ui/data-display/Badge'
import { getSocket } from '@/lib/socket.lib'
import { useUserAuth } from '@/contexts/UserAuthContext'

const STORAGE_KEY = 'prince-e2ee-convo-config'

// ── Types ─────────────────────────────────────────────────────────────────────

interface LogEntry {
  message: string
  timestamp: number
  id: number
}

// ── Helpers ───────────────────────────────────────────────────────────────────

let logCounter = 0

function makeLog(message: string, timestamp?: number): LogEntry {
  return { message, timestamp: timestamp ?? Date.now(), id: ++logCounter }
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour12: false })
}

// ── API calls ─────────────────────────────────────────────────────────────────

async function apiStart(payload: object): Promise<{ ok?: boolean; error?: string }> {
  const res = await fetch('/api/v1/e2ee-convo/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  })
  return res.json() as Promise<{ ok?: boolean; error?: string }>
}

async function apiStop(): Promise<void> {
  await fetch('/api/v1/e2ee-convo/stop', {
    method: 'POST',
    credentials: 'include',
  })
}

async function apiStatus(): Promise<{ running: boolean; sentCount: number }> {
  const res = await fetch('/api/v1/e2ee-convo/status', {
    credentials: 'include',
  })
  return res.json() as Promise<{ running: boolean; sentCount: number }>
}

// ── Sub-components ────────────────────────────────────────────────────────────

function FormLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-label-sm font-medium text-on-surface-variant mb-1.5">
      {children}
    </label>
  )
}

function FormInput({
  value,
  onChange,
  placeholder,
  type = 'text',
  disabled,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  disabled?: boolean
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className="
        w-full rounded-xl border-2 border-outline bg-surface-container-lowest
        px-4 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-variant/50
        focus:border-primary focus:outline-none
        disabled:opacity-50 disabled:cursor-not-allowed
        transition-colors duration-fast
      "
    />
  )
}

function FormTextarea({
  value,
  onChange,
  placeholder,
  rows = 5,
  disabled,
  mono,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  rows?: number
  disabled?: boolean
  mono?: boolean
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      disabled={disabled}
      className={`
        w-full rounded-xl border-2 border-outline bg-surface-container-lowest
        px-4 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-variant/50
        focus:border-primary focus:outline-none resize-y
        disabled:opacity-50 disabled:cursor-not-allowed
        transition-colors duration-fast
        ${mono ? 'font-mono text-body-sm' : ''}
      `}
    />
  )
}

function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className="flex items-center gap-3 text-left group disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <span
        className={`
          relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 transition-colors duration-fast
          ${checked ? 'border-primary bg-primary' : 'border-outline bg-surface-container'}
        `}
      >
        <span
          className={`
            absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-fast
            ${checked ? 'translate-x-5' : 'translate-x-0'}
          `}
        />
      </span>
      <span className="text-body-md text-on-surface group-hover:text-primary transition-colors duration-fast">
        {label}
      </span>
    </button>
  )
}

// ── Log Panel ─────────────────────────────────────────────────────────────────

function LogPanel({
  logs,
  onClear,
}: {
  logs: LogEntry[]
  onClear: () => void
}) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [logs])

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span className="text-label-md font-semibold text-on-surface">
            Live Logs
          </span>
          <Badge variant="tonal" color="default" className="text-label-xs">
            {logs.length}
          </Badge>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="flex items-center gap-1.5 text-label-sm text-on-surface-variant hover:text-error transition-colors duration-fast"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      <div
        className="
          flex-1 min-h-[280px] max-h-[480px] overflow-y-auto rounded-xl
          bg-[#0d1117] border border-outline-variant p-4 font-mono text-xs
          leading-relaxed space-y-0.5
        "
      >
        {logs.length === 0 ? (
          <p className="text-[#6e7681] select-none">
            Logs will appear here when a job is running…
          </p>
        ) : (
          logs.map((entry) => (
            <div key={entry.id} className="flex gap-2">
              <span className="text-[#6e7681] shrink-0">
                {formatTime(entry.timestamp)}
              </span>
              <span className="text-[#c9d1d9] break-all whitespace-pre-wrap">
                {entry.message}
              </span>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function E2EEConvoPage() {
  const { user } = useUserAuth()

  // ── Form state ──────────────────────────────────────────────────────────────
  const [uid, setUid] = useState('')
  const [name, setName] = useState('')
  const [messagesText, setMessagesText] = useState('')
  const [appstateText, setAppstateText] = useState('')
  const [useE2EE, setUseE2EE] = useState(true)
  const [freshSessionPerMessage, setFreshSessionPerMessage] = useState(true)
  const [delayMs, setDelayMs] = useState(3000)
  const [loop, setLoop] = useState(true)
  const [maxMessages, setMaxMessages] = useState(0)

  // ── Runtime state ───────────────────────────────────────────────────────────
  const [running, setRunning] = useState(false)
  const [sentCount, setSentCount] = useState(0)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [savedIndicator, setSavedIndicator] = useState(false)

  const pushLog = useCallback((message: string, timestamp?: number) => {
    setLogs((prev) => [...prev, makeLog(message, timestamp)])
  }, [])

  // ── Load saved configuration from localStorage ───────────────────────────────
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const cfg = JSON.parse(saved) as Record<string, unknown>
        if (typeof cfg.uid === 'string') setUid(cfg.uid)
        if (typeof cfg.name === 'string') setName(cfg.name)
        if (typeof cfg.messagesText === 'string') setMessagesText(cfg.messagesText)
        if (typeof cfg.appstateText === 'string') setAppstateText(cfg.appstateText)
        if (typeof cfg.useE2EE === 'boolean') setUseE2EE(cfg.useE2EE)
        if (typeof cfg.freshSessionPerMessage === 'boolean') setFreshSessionPerMessage(cfg.freshSessionPerMessage)
        if (typeof cfg.delayMs === 'number') setDelayMs(cfg.delayMs)
        if (typeof cfg.loop === 'boolean') setLoop(cfg.loop)
        if (typeof cfg.maxMessages === 'number') setMaxMessages(cfg.maxMessages)
      }
    } catch {
      // ignore corrupt storage
    }
  }, [])

  // ── Socket.IO room subscription ─────────────────────────────────────────────
  useEffect(() => {
    const socket = getSocket()
    if (!socket.connected) socket.connect()

    const userId = user?.id
    if (!userId) return

    socket.emit('e2ee-convo:subscribe', userId)

    const handleLog = (data: { message: string; timestamp: number }) => {
      pushLog(data.message, data.timestamp)
    }

    const handleDone = (data: { sentCount: number }) => {
      setRunning(false)
      setSentCount(data.sentCount)
    }

    const handleStatus = (data: { running: boolean; sentCount: number }) => {
      setRunning(data.running)
      setSentCount(data.sentCount)
    }

    socket.on('e2ee-convo:log', handleLog)
    socket.on('e2ee-convo:done', handleDone)
    socket.on('e2ee-convo:status', handleStatus)

    return () => {
      socket.emit('e2ee-convo:unsubscribe', userId)
      socket.off('e2ee-convo:log', handleLog)
      socket.off('e2ee-convo:done', handleDone)
      socket.off('e2ee-convo:status', handleStatus)
    }
  }, [user?.id, pushLog])

  // ── Initial status fetch ────────────────────────────────────────────────────
  useEffect(() => {
    void apiStatus()
      .then((s) => {
        setRunning(s.running)
        setSentCount(s.sentCount)
      })
      .finally(() => setLoading(false))
  }, [])

  // ── Handlers ────────────────────────────────────────────────────────────────
  const handleStart = async () => {
    setError(null)

    const messages = messagesText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)

    if (!uid.trim()) { setError('Recipient UID is required.'); return }
    if (messages.length === 0) { setError('Please enter at least one message.'); return }
    if (!appstateText.trim()) { setError('Appstate (cookies JSON) is required.'); return }

    let parsedAppstate: unknown[]
    try {
      const parsed = JSON.parse(appstateText.trim()) as unknown
      if (!Array.isArray(parsed)) throw new Error('Must be a JSON array')
      parsedAppstate = parsed
    } catch {
      setError('Appstate must be a valid JSON array (Facebook cookie array).')
      return
    }

    setRunning(true)
    setSentCount(0)
    pushLog('⏳ Sending job to server…')

    const result = await apiStart({
      uid: uid.trim(),
      name: name.trim(),
      messages,
      appstate: parsedAppstate,
      useE2EE,
      freshSessionPerMessage,
      delayMs,
      loop,
      maxMessages,
    })

    if (result.error) {
      setRunning(false)
      setError(result.error)
    }
  }

  const handleStop = async () => {
    await apiStop()
    setRunning(false)
  }

  const handleSaveConfig = () => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ uid, name, messagesText, appstateText, useE2EE, freshSessionPerMessage, delayMs, loop, maxMessages }),
      )
      setSavedIndicator(true)
      setTimeout(() => setSavedIndicator(false), 2500)
    } catch {
      // ignore storage errors
    }
  }

  const isFormDisabled = running || loading

  return (
    <div className="flex flex-col gap-6">
      <Helmet>
        <title>Prince E2EE Convo</title>
      </Helmet>

      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <img
              src="/prince-profile.jpg"
              alt="Prince Malhotra"
              className="h-10 w-10 rounded-full object-cover ring-2 ring-primary/30 shrink-0"
            />
            <div>
              <h1 className="text-headline-md font-semibold text-on-surface">
                Prince E2EE Convo
              </h1>
              <p className="text-label-xs text-on-surface-variant/70">
                Developed by Prince Malhotra
              </p>
            </div>
          </div>
          <p className="mt-2 text-body-md text-on-surface-variant">
            Send looped messages via Facebook Messenger (E2EE or plain MQTT).
          </p>
        </div>

        {/* Status pill */}
        <div className="flex items-center gap-3">
          {running && (
            <span className="flex items-center gap-1.5 text-label-sm text-success font-medium">
              <span className="h-2 w-2 rounded-full bg-success animate-pulse" />
              Running · {sentCount} sent
            </span>
          )}
          {!running && sentCount > 0 && (
            <span className="text-label-sm text-on-surface-variant">
              Last session: {sentCount} sent
            </span>
          )}
        </div>
      </div>

      {/* ── Error ────────────────────────────────────────────────────────── */}
      {error && (
        <Alert variant="tonal" color="error" title="Error" message={error} />
      )}

      {/* ── Main layout — config left, logs right ───────────────────────── */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Config panel */}
        <Card.Root variant="elevated" shadowElevation={1} padding="lg">
          <div className="flex flex-col gap-5">
            <p className="text-title-sm font-semibold text-on-surface border-b border-outline-variant pb-3">
              Configuration
            </p>

            {/* UID + Name row */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FormLabel>
                  <span className="flex items-center gap-1.5">
                    <Hash className="h-3.5 w-3.5" />
                    Recipient UID
                  </span>
                </FormLabel>
                <FormInput
                  value={uid}
                  onChange={setUid}
                  placeholder="100012345678901"
                  disabled={isFormDisabled}
                />
              </div>
              <div>
                <FormLabel>
                  <span className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" />
                    Recipient Name{' '}
                    <span className="font-normal text-on-surface-variant/60">(optional)</span>
                  </span>
                </FormLabel>
                <FormInput
                  value={name}
                  onChange={setName}
                  placeholder="Rahul (leave blank to skip)"
                  disabled={isFormDisabled}
                />
                <p className="mt-1 text-label-xs text-on-surface-variant/60">
                  {name.trim()
                    ? `Messages will be prefixed with "${name.trim()}"`
                    : 'No prefix — messages sent as-is'}
                </p>
              </div>
            </div>

            {/* Messages */}
            <div>
              <FormLabel>
                <span className="flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Messages{' '}
                  <span className="font-normal text-on-surface-variant/70">
                    (one per line · use {'{name}'} placeholder)
                  </span>
                </span>
              </FormLabel>
              <FormTextarea
                value={messagesText}
                onChange={setMessagesText}
                placeholder={
                  'Hello {name}! 👋\nKya haal hai {name}?\n{name} bhai, jawab de!'
                }
                rows={5}
                disabled={isFormDisabled}
              />
              <p className="mt-1 text-label-xs text-on-surface-variant/60">
                {messagesText.split('\n').filter((l) => l.trim()).length} message
                {messagesText.split('\n').filter((l) => l.trim()).length !== 1
                  ? 's'
                  : ''}{' '}
                loaded
              </p>
            </div>

            {/* Appstate */}
            <div>
              <FormLabel>
                <span className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" />
                  Appstate{' '}
                  <span className="font-normal text-on-surface-variant/70">
                    (Facebook cookie JSON array)
                  </span>
                </span>
              </FormLabel>
              <FormTextarea
                value={appstateText}
                onChange={setAppstateText}
                placeholder={'[{"key":"c_user","value":"100012345..."}]'}
                rows={4}
                disabled={isFormDisabled}
                mono
              />
            </div>

            {/* Toggles row */}
            <div className="flex flex-wrap gap-6">
              <Toggle
                checked={useE2EE}
                onChange={(v) => {
                  setUseE2EE(v)
                  if (!v) setFreshSessionPerMessage(false)
                  else setFreshSessionPerMessage(true)
                }}
                label="Use E2EE"
                disabled={isFormDisabled}
              />
              {useE2EE && (
                <Toggle
                  checked={freshSessionPerMessage}
                  onChange={setFreshSessionPerMessage}
                  label="Fresh session per message"
                  disabled={isFormDisabled}
                />
              )}
              <Toggle
                checked={loop}
                onChange={setLoop}
                label="Loop messages"
                disabled={isFormDisabled}
              />
            </div>
            {useE2EE && (
              <p className="text-label-xs text-on-surface-variant/60 -mt-2">
                {freshSessionPerMessage
                  ? 'Fresh session per message: each send re-establishes E2EE sessions so all messages are delivered even to unaccepted conversations.'
                  : 'Fresh session OFF: messages 2+ will be ratcheted Whisper messages — Facebook may hold them until the recipient accepts the conversation.'}
              </p>
            )}

            {/* Delay + Max messages */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FormLabel>
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    Delay between messages
                  </span>
                </FormLabel>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={500}
                    max={30000}
                    step={500}
                    value={delayMs}
                    onChange={(e) => setDelayMs(Number(e.target.value))}
                    disabled={isFormDisabled}
                    className="flex-1 accent-primary disabled:opacity-50"
                  />
                  <span className="text-label-sm text-on-surface-variant w-16 text-right shrink-0">
                    {delayMs >= 1000
                      ? `${(delayMs / 1000).toFixed(1)}s`
                      : `${delayMs}ms`}
                  </span>
                </div>
              </div>

              <div>
                <FormLabel>
                  <span className="flex items-center gap-1.5">
                    <Infinity className="h-3.5 w-3.5" />
                    Max messages{' '}
                    <span className="font-normal text-on-surface-variant/70">
                      (0 = unlimited)
                    </span>
                  </span>
                </FormLabel>
                <FormInput
                  value={String(maxMessages)}
                  onChange={(v) => setMaxMessages(Math.max(0, parseInt(v) || 0))}
                  type="number"
                  placeholder="0"
                  disabled={isFormDisabled}
                />
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-col gap-3 pt-1 border-t border-outline-variant">
              {/* Save Configuration */}
              <Button
                variant="tonal"
                color="primary"
                size="md"
                leftIcon={
                  savedIndicator ? (
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )
                }
                onClick={handleSaveConfig}
                disabled={isFormDisabled}
                className="w-full"
              >
                {savedIndicator ? 'Configuration Saved!' : 'Save Configuration'}
              </Button>

              <div className="flex gap-3">
              {!running ? (
                <Button
                  variant="filled"
                  color="primary"
                  size="md"
                  leftIcon={<Play className="h-4 w-4" />}
                  onClick={() => void handleStart()}
                  disabled={loading}
                  className="flex-1"
                >
                  Start
                </Button>
              ) : (
                <Button
                  variant="filled"
                  color="error"
                  size="md"
                  leftIcon={<Square className="h-4 w-4" />}
                  onClick={() => void handleStop()}
                  className="flex-1"
                >
                  Stop
                </Button>
              )}

              {running && (
                <div className="flex items-center gap-2 text-label-sm text-on-surface-variant">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  {sentCount} sent
                </div>
              )}
              </div>
            </div>
          </div>
        </Card.Root>

        {/* Log panel */}
        <Card.Root variant="elevated" shadowElevation={1} padding="lg">
          <LogPanel logs={logs} onClear={() => setLogs([])} />
        </Card.Root>
      </div>
    </div>
  )
}
