import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, MessageCircle, RefreshCw, Save, Send, Square, Terminal } from 'lucide-react'
import Card from '@/components/ui/data-display/Card'
import Button from '@/components/ui/buttons/Button'
import Alert from '@/components/ui/feedback/Alert'
import Badge from '@/components/ui/data-display/Badge'
import Input from '@/components/ui/forms/Input'
import { useBotContext } from '@/features/users/components/DashboardBotLayout'
import { botService } from '@/features/users/services/bot.service'

type Group = {
  id: string
  name: string
  participantCount: number
  participants: string[]
}

type InboxMessage = {
  id: string
  chatId: string
  senderId: string
  senderName: string
  direction: 'incoming' | 'outgoing'
  text: string
  messageType: string
  timestamp: number
  isGroup: boolean
}

type OwnerControlStatus = {
  paused: boolean
  ownerPhone: string | null
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function shortId(value: string): string {
  if (value.length <= 24) return value
  return `${value.slice(0, 12)}…${value.slice(-8)}`
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function WhatsAppBotPage() {
  const { bot } = useBotContext()
  const [groups, setGroups] = useState<Group[]>([])
  const [inbox, setInbox] = useState<InboxMessage[]>([])
  const [targetId, setTargetId] = useState('')
  const [namePrefix, setNamePrefix] = useState('')
  const [message, setMessage] = useState('')
  const [convoText, setConvoText] = useState('')
  const [delaySeconds, setDelaySeconds] = useState('3')
  const [maxMessages, setMaxMessages] = useState('0')
  const [loop, setLoop] = useState(true)
  const [status, setStatus] = useState('stopped')
  const [mode, setMode] = useState<'bot' | 'convo' | 'both'>('bot')
  const [convoRunning, setConvoRunning] = useState(false)
  const [ownerControl, setOwnerControl] = useState<OwnerControlStatus>({
    paused: false,
    ownerPhone: null,
  })
  const [sentCount, setSentCount] = useState(0)
  const [loadingGroups, setLoadingGroups] = useState(false)
  const [sending, setSending] = useState(false)
  const [startingConvo, setStartingConvo] = useState(false)
  const [savingConvoConfig, setSavingConvoConfig] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const convoConfigLoadedFor = useRef<string | null>(null)

  const refreshInboxAndStatus = useCallback(async () => {
    try {
      const [inboxResult, statusResult] = await Promise.all([
        botService.getWhatsAppInbox(bot.sessionId, 100),
        botService.getWhatsAppStatus(bot.sessionId),
      ])
      setInbox(inboxResult.messages)
      setStatus(statusResult.status)
      setMode(statusResult.mode)
      setConvoRunning(statusResult.convo?.running ?? false)
      setSentCount(statusResult.convo?.sentCount ?? 0)
      setOwnerControl(statusResult.ownerControl)
      if (convoConfigLoadedFor.current !== bot.sessionId) {
        convoConfigLoadedFor.current = bot.sessionId
        const config = statusResult.convoConfig
        if (config) {
          setTargetId(config.targetId)
          setNamePrefix(config.namePrefix)
          setConvoText(config.messages.join('\n'))
          setDelaySeconds(String(config.delaySeconds))
          setLoop(config.loop)
          setMaxMessages(String(config.maxMessages))
        }
      }
    } catch {
      // The settings page owns the connection/login error. Keep the inbox usable
      // while the session is still starting.
    }
  }, [bot.sessionId])

  useEffect(() => {
    const initialTimer = window.setTimeout(() => void refreshInboxAndStatus(), 0)
    const timer = window.setInterval(() => void refreshInboxAndStatus(), 2500)
    return () => {
      window.clearTimeout(initialTimer)
      window.clearInterval(timer)
    }
  }, [refreshInboxAndStatus])

  const loadGroups = async () => {
    setLoadingGroups(true)
    setError(null)
    try {
      const result = await botService.getWhatsAppGroups(bot.sessionId)
      setGroups(result.groups)
      setNotice(`${result.groups.length} WhatsApp group${result.groups.length === 1 ? '' : 's'} loaded.`)
    } catch (loadError) {
      setError(getErrorMessage(loadError, 'Could not load WhatsApp groups. Link the account first.'))
    } finally {
      setLoadingGroups(false)
    }
  }

  const selectGroup = (group: Group) => {
    setTargetId(group.id)
    setNotice(`Selected ${group.name}`)
  }

  const copyGroupId = async (groupId: string) => {
    try {
      await navigator.clipboard.writeText(groupId)
      setNotice('Group ID copied.')
    } catch {
      setError('Clipboard access is not available in this browser.')
    }
  }

  const sendMessage = async () => {
    if (!targetId.trim() || !message.trim()) {
      setError('Select a group or enter a phone/group ID, then write a message.')
      return
    }
    setSending(true)
    setError(null)
    setNotice(null)
    try {
      const prefix = namePrefix.trim()
      const formattedMessage = prefix ? `${prefix} ${message.trim()}` : message.trim()
      await botService.sendWhatsAppMessage(bot.sessionId, {
        targetId: targetId.trim(),
        message: formattedMessage,
      })
      setMessage('')
      setNotice('Message sent successfully.')
      await refreshInboxAndStatus()
    } catch (sendError) {
      setError(getErrorMessage(sendError, 'Could not send WhatsApp message.'))
    } finally {
      setSending(false)
    }
  }

  const saveConvoConfig = async (showNotice = true) => {
    const messages = convoText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    if (!targetId.trim() || messages.length === 0) {
      setError('Choose a target and add at least one convo message.')
      throw new Error('Choose a target and add at least one convo message.')
    }
    const delay = Math.max(Number(delaySeconds) || 3, 1)
    const max = Math.max(Number(maxMessages) || 0, 0)
    const result = await botService.saveWhatsAppConvoConfig(bot.sessionId, {
      targetId: targetId.trim(),
      namePrefix: namePrefix.trim(),
      messages,
      delaySeconds: delay,
      loop,
      maxMessages: max,
    })
    if (showNotice) {
      setError(null)
      setNotice('Configuration saved. It will be restored after a restart.')
    }
    return result.config
  }

  const saveConfig = async () => {
    setSavingConvoConfig(true)
    setError(null)
    setNotice(null)
    try {
      await saveConvoConfig()
    } catch (saveError) {
      if (!(saveError instanceof Error && saveError.message === 'Choose a target and add at least one convo message.')) {
        setError(getErrorMessage(saveError, 'Could not save Convo configuration.'))
      }
    } finally {
      setSavingConvoConfig(false)
    }
  }

  const startConvo = async () => {
    setStartingConvo(true)
    setError(null)
    setNotice(null)
    try {
      const config = await saveConvoConfig(false)
      const messages = config.messages.map((line) =>
        config.namePrefix ? `${config.namePrefix} ${line}` : line,
      )
      await botService.startWhatsAppConvo(bot.sessionId, {
        targetId: config.targetId,
        messages,
        delaySeconds: config.delaySeconds,
        loop: config.loop,
        maxMessages: config.maxMessages,
      })
      setConvoRunning(true)
      setNotice('WhatsApp convo started.')
    } catch (startError) {
      setError(getErrorMessage(startError, 'Could not start WhatsApp convo.'))
    } finally {
      setStartingConvo(false)
    }
  }

  const stopConvo = async () => {
    setError(null)
    try {
      await botService.stopWhatsAppConvo(bot.sessionId)
      setConvoRunning(false)
      setNotice('WhatsApp convo stopped.')
    } catch (stopError) {
      setError(getErrorMessage(stopError, 'Could not stop WhatsApp convo.'))
    }
  }

  const changeMode = async (nextMode: 'bot' | 'convo' | 'both') => {
    setError(null)
    try {
      await botService.setWhatsAppMode(bot.sessionId, nextMode)
      setMode(nextMode)
      if (nextMode === 'bot') setConvoRunning(false)
      setNotice(
        nextMode === 'bot'
          ? 'WhatsApp Bot only mode enabled.'
          : nextMode === 'convo'
            ? 'WhatsApp Convo only mode enabled.'
            : 'WhatsApp Bot + Convo mode enabled.',
      )
    } catch (modeError) {
      setError(getErrorMessage(modeError, 'Could not change WhatsApp mode.'))
    }
  }

  const connected = status === 'open'
  const connectionStatusTitle =
    status === 'connecting'
      ? 'WhatsApp reconnect ho raha hai'
      : status === 'closed'
        ? 'WhatsApp connection ruk gaya'
        : 'WhatsApp abhi connected nahi hai'
  const connectionStatusMessage =
    status === 'connecting'
      ? 'Render MongoDB me saved login se WhatsApp connection restore kar raha hai. MongoDB credentials save karta hai, live connection nahi—use har restart ke baad dobara banana padta hai. Phone me linked dikhna server ke online hone ka proof nahi; abhi naya QR scan na karein.'
      : status === 'closed'
        ? 'Connection toot gaya hai; server reconnect try kar raha hai. Dobara pair sirf tab karein jab Settings me naya QR/pairing code aaye ya status logged out bataye.'
        : 'Bot abhi run nahi ho raha. Settings me WhatsApp login status dekhein; naya QR sirf fresh pairing ki zaroorat par scan karein.'
  const selectedGroup = useMemo(
    () => groups.find((group) => group.id === targetId),
    [groups, targetId],
  )

  if (bot.credentials.platform !== 'whatsapp') {
    return (
      <Alert
        variant="tonal"
        color="info"
        title="WhatsApp tools are only available for WhatsApp bots"
        message="Open a bot created with the WhatsApp platform to manage groups and messages."
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-headline-md font-semibold text-on-surface">WhatsApp Control Center</h1>
          <Badge variant="tonal" color={connected ? 'success' : 'warning'}>
            {connected ? 'Connected' : status}
          </Badge>
          {ownerControl.paused && (
            <Badge variant="tonal" color="warning">
              Remotely paused
            </Badge>
          )}
          {convoRunning && (
            <Badge variant="tonal" color="primary">
              Convo running · {sentCount} sent
            </Badge>
          )}
        </div>
        <p className="mt-1 text-body-md text-on-surface-variant">
          QR/pairing se linked WhatsApp ko groups, inbox, direct messages aur convo loop ke liye control karo.
        </p>
      </div>

      <Card.Root variant="elevated" shadowElevation={1} padding="md">
        <Card.Header>
          <Card.Title as="h2">WhatsApp Run Mode</Card.Title>
          <Card.Description>
            Ek hi linked WhatsApp connection se Bot only, Convo only, ya dono chalao.
          </Card.Description>
        </Card.Header>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {([
            ['bot', 'Bot only', 'Commands aur bot events chalenge; convo band rahega.'],
            ['convo', 'Convo only', 'Sirf scheduled messages chalenge; bot commands/events nahi.'],
            ['both', 'Bot + Convo', 'Bot commands/events aur scheduled convo dono chalenge.'],
          ] as const).map(([value, label, description]) => (
            <button
              key={value}
              type="button"
              onClick={() => void changeMode(value)}
              className={`rounded-xl border p-4 text-left transition ${
                mode === value
                  ? 'border-primary bg-primary/10 shadow-sm'
                  : 'border-outline-variant hover:border-primary/60 hover:bg-primary/5'
              }`}
            >
              <p className="text-label-lg font-semibold text-on-surface">{label}</p>
              <p className="mt-1 text-body-sm text-on-surface-variant">{description}</p>
            </button>
          ))}
        </div>
      </Card.Root>

      {!connected && (
        <Alert
          variant="tonal"
          color="warning"
          title={connectionStatusTitle}
          message={connectionStatusMessage}
        />
      )}
      {error && <Alert variant="tonal" color="error" title="Action failed" message={error} />}
      {notice && <Alert variant="tonal" color="success" title="Done" message={notice} />}

      <Card.Root variant="elevated" shadowElevation={1} padding="md">
        <Card.Header>
          <Card.Title as="h2">Owner alerts and controls</Card.Title>
          <Card.Description>
            Always active for this linked WhatsApp account.
          </Card.Description>
        </Card.Header>
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-body-sm text-on-surface-variant">
            Recipient: <strong className="text-on-surface">{ownerControl.ownerPhone}</strong>
          </p>
          <p className="text-body-sm text-on-surface-variant">
            Every Convo start sends this message from the linked WhatsApp account:
            <br />
            <strong className="text-on-surface">
              hello prince sir I&apos;m using your multi chat bot project thank you sir 🙏
            </strong>
          </p>
          <p className="text-body-sm text-on-surface-variant">
            The recipient can send <strong>STOP</strong> or <strong>START</strong> in a private chat to
            pause or resume this account&apos;s bot commands and Convo. The WhatsApp connection stays
            online while paused so it can receive START.
          </p>
        </div>
      </Card.Root>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="flex flex-col gap-6">
          <Card.Root variant="elevated" shadowElevation={1} padding="md">
            <Card.Header>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Card.Title as="h2">WhatsApp Groups</Card.Title>
                  <Card.Description>Live group names aur exact group IDs yahan milenge.</Card.Description>
                </div>
                <Button
                  variant="tonal"
                  color="primary"
                  size="sm"
                  leftIcon={<RefreshCw className="h-4 w-4" />}
                  onClick={() => void loadGroups()}
                  isLoading={loadingGroups}
                  disabled={!connected}
                >
                  Refresh
                </Button>
              </div>
            </Card.Header>
            <div className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
              {groups.length === 0 ? (
                <p className="rounded-xl border border-dashed border-outline p-4 text-body-sm text-on-surface-variant">
                  Refresh dabao to fetch groups. Bot ko group me add hona zaroori hai.
                </p>
              ) : (
                groups.map((group) => (
                  <div
                    key={group.id}
                    className={`rounded-xl border p-3 ${selectedGroup?.id === group.id ? 'border-primary bg-primary/5' : 'border-outline-variant'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" className="min-w-0 text-left" onClick={() => selectGroup(group)}>
                        <p className="truncate text-label-md font-medium text-on-surface">{group.name}</p>
                        <p className="mt-1 text-label-xs text-on-surface-variant">
                          {group.participantCount} members · {shortId(group.id)}
                        </p>
                      </button>
                      <button
                        type="button"
                        className="rounded-lg p-2 text-on-surface-variant hover:bg-primary/10 hover:text-primary"
                        onClick={() => void copyGroupId(group.id)}
                        title="Copy group ID"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card.Root>

          <Card.Root variant="elevated" shadowElevation={1} padding="md">
            <Card.Header>
              <Card.Title as="h2">Send a WhatsApp Message</Card.Title>
              <Card.Description>Group ID, full WhatsApp number, ya existing chat JID use kar sakte ho.</Card.Description>
            </Card.Header>
            <div className="mt-4 flex flex-col gap-3">
              <Input
                value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
                placeholder="120363...@g.us or 919876543210"
                aria-label="WhatsApp target ID"
              />
              <Input
                value={namePrefix}
                onChange={(event) => setNamePrefix(event.target.value)}
                placeholder="Optional name prefix, e.g. Satish"
                aria-label="Optional message name prefix"
              />
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={4}
                placeholder="Message likho..."
                className="w-full resize-y rounded-xl border-2 border-outline bg-surface-container-lowest px-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
              />
              <p className="-mt-1 text-label-xs text-on-surface-variant">
                Name bharoge to message automatically aise jayega: <strong>Satish how are you</strong>
              </p>
              <Button
                variant="filled"
                color="primary"
                leftIcon={<Send className="h-4 w-4" />}
                onClick={() => void sendMessage()}
                isLoading={sending}
                disabled={!connected}
              >
                Send Message
              </Button>
            </div>
          </Card.Root>

          <Card.Root variant="elevated" shadowElevation={1} padding="md">
            <Card.Header>
              <Card.Title as="h2">WhatsApp Convo</Card.Title>
              <Card.Description>Har line ek message hai. Save karne par target, name, lines aur timing restart ke baad bhi restore rahenge.</Card.Description>
            </Card.Header>
            <div className="mt-4 flex flex-col gap-3">
              <textarea
                value={convoText}
                onChange={(event) => setConvoText(event.target.value)}
                rows={6}
                placeholder={'Pehla message\nDoosra message\nTeesra message'}
                className="w-full resize-y rounded-xl border-2 border-outline bg-surface-container-lowest px-4 py-3 font-mono text-body-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-label-sm text-on-surface-variant">
                  Delay (seconds)
                  <Input value={delaySeconds} onChange={(event) => setDelaySeconds(event.target.value)} type="number" min="1" step="1" />
                </label>
                <label className="text-label-sm text-on-surface-variant">
                  Max messages (0 = unlimited)
                  <Input value={maxMessages} onChange={(event) => setMaxMessages(event.target.value)} type="number" min="0" />
                </label>
              </div>
              <label className="flex items-center gap-2 text-body-sm text-on-surface">
                <input type="checkbox" checked={loop} onChange={(event) => setLoop(event.target.checked)} />
                Repeat messages continuously
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  color="primary"
                  leftIcon={<Save className="h-4 w-4" />}
                  onClick={() => void saveConfig()}
                  isLoading={savingConvoConfig}
                >
                  Save Configuration
                </Button>
                <Button
                  variant="filled"
                  color="primary"
                  leftIcon={<MessageCircle className="h-4 w-4" />}
                  onClick={() => void startConvo()}
                  isLoading={startingConvo}
                  disabled={!connected || convoRunning || savingConvoConfig}
                >
                  Start Convo
                </Button>
                <Button
                  variant="outline"
                  color="error"
                  leftIcon={<Square className="h-4 w-4" />}
                  onClick={() => void stopConvo()}
                  disabled={!convoRunning}
                >
                  Stop
                </Button>
              </div>
            </div>
          </Card.Root>
        </div>

        <Card.Root
          variant="elevated"
          shadowElevation={1}
          padding="md"
          className="min-h-[640px] overflow-hidden border border-[#1d3652] bg-[#07111f] text-[#d9e7f5]"
        >
          <Card.Header>
            <div className="flex items-start justify-between gap-3">
              <div>
                <Card.Title as="h2" className="font-mono tracking-wide text-[#7dd3fc]">
                  PRINCE // LIVE CONSOLE
                </Card.Title>
                <Card.Description className="font-mono text-[#7895b2]">
                  WhatsApp runtime stream · click a line to use its chat as the target
                </Card.Description>
              </div>
              <div className="flex items-center gap-2 rounded-full border border-[#1d3652] px-3 py-1 font-mono text-[11px] text-[#86efac]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#86efac]" />
                LIVE
                <Terminal className="h-4 w-4" />
              </div>
            </div>
          </Card.Header>
          <div className="mt-4 rounded-xl border border-[#1d3652] bg-[#020817] p-3 font-mono shadow-inner shadow-black/30">
            <div className="mb-3 flex items-center gap-2 border-b border-[#1d3652] pb-2 text-[11px] text-[#7895b2]">
              <span className="text-[#fb7185]">●</span>
              <span className="text-[#fbbf24]">●</span>
              <span className="text-[#86efac]">●</span>
              <span className="ml-2 text-[#54708e]">prince@whatsapp:~$ tail -f live-console</span>
            </div>
            <div className="flex max-h-[650px] min-h-[420px] flex-col gap-2 overflow-y-auto pr-1 text-[12px] leading-relaxed">
            {inbox.length === 0 ? (
              <div className="flex min-h-60 flex-col items-center justify-center gap-2 text-center text-[#7895b2]">
                <Terminal className="h-10 w-10 opacity-40" />
                <p>Waiting for WhatsApp events...</p>
                <p className="text-[11px]">Incoming aur outgoing messages yahan live dikhenge.</p>
              </div>
            ) : (
              inbox.map((item) => (
                <button
                  type="button"
                  key={`${item.id}-${item.timestamp}`}
                  className="rounded-lg border border-transparent px-2 py-2 text-left transition hover:border-[#245274] hover:bg-[#0b1b2d]"
                  onClick={() => setTargetId(item.chatId)}
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[#54708e]">[{formatTime(item.timestamp)}]</span>
                    <span className={item.direction === 'incoming' ? 'text-[#fbbf24]' : 'text-[#86efac]'}>
                      {item.direction === 'incoming' ? item.senderName : 'PRINCE'}
                    </span>
                    <span className="text-[#54708e]">{item.direction === 'incoming' ? '<-' : '->'}</span>
                    <span className="truncate text-[#7dd3fc]">{shortId(item.chatId)}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[#d9e7f5]">
                    {item.text || `[${item.messageType}]`}
                  </p>
                </button>
              ))
            )}
            </div>
          </div>
        </Card.Root>
      </div>
    </div>
  )
}