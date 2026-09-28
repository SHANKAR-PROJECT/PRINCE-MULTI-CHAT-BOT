import { Helmet } from '@dr.pogodin/react-helmet'
import { useState } from 'react'
import { cn } from '@/utils/cn.util'
import { PLATFORM_LABELS } from '@/constants/platform.constants'
import Table from '@/components/ui/data-display/Table'
import EmptyState from '@/components/ui/data-display/EmptyState'
import Input from '@/components/ui/forms/Input'
import {
  Bot,
  Search,
  Eye,
  EyeOff,
  Copy,
  Check,
  ShieldPlus,
  X,
  Play,
  Square,
} from 'lucide-react'
import Badge from '@/components/ui/data-display/Badge'
import { useAdminBots } from '@/features/admin/hooks/useAdminBots'
import { useDebounce } from '@/hooks/useDebounce'
import Dialog from '@/components/ui/overlay/Dialog'
import Button from '@/components/ui/buttons/Button'
import Alert from '@/components/ui/feedback/Alert'
import adminService from '@/features/admin/services/admin.service'
import type {
  AdminBotItemDto,
  BotCredentials,
} from '@/features/admin/services/admin.service'

// ── Credential Viewer ─────────────────────────────────────────────────────────

interface CredentialFieldProps {
  label: string
  value: string
  mono?: boolean
}

function CredentialField({ label, value, mono = true }: CredentialFieldProps) {
  const [revealed, setRevealed] = useState(false)
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const masked = '•'.repeat(Math.min(value.length, 40))

  return (
    <div className="flex flex-col gap-1">
      <span className="text-label-sm font-medium text-on-surface-variant uppercase tracking-wider">
        {label}
      </span>
      <div className="flex items-center gap-2 bg-surface-container rounded-lg px-3 py-2 border border-outline-variant">
        <span
          className={`flex-1 text-body-sm break-all ${mono ? 'font-mono' : ''} text-on-surface`}
        >
          {revealed ? value : masked}
        </span>
        <button
          type="button"
          onClick={() => setRevealed((r) => !r)}
          className="shrink-0 text-on-surface-variant hover:text-on-surface transition-colors p-1 rounded"
          title={revealed ? 'Hide' : 'Reveal'}
        >
          {revealed ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="shrink-0 text-on-surface-variant hover:text-on-surface transition-colors p-1 rounded"
          title="Copy to clipboard"
        >
          {copied ? (
            <Check className="h-4 w-4 text-tertiary" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  )
}

function renderCredentialFields(creds: BotCredentials) {
  switch (creds.platform) {
    case 'discord':
      return (
        <>
          <CredentialField label="Bot Token" value={creds.discordToken} />
          <CredentialField
            label="Client ID"
            value={creds.discordClientId}
            mono={false}
          />
        </>
      )
    case 'telegram':
      return <CredentialField label="Bot Token" value={creds.telegramToken} />
    case 'facebook-page':
      return (
        <>
          <CredentialField label="Page Access Token" value={creds.fbAccessToken} />
          <CredentialField label="Page ID" value={creds.fbPageId} mono={false} />
        </>
      )
    case 'facebook-messenger':
      return (
        <CredentialField label="Appstate / Cookies" value={creds.appstate} />
      )
    default:
      return (
        <p className="text-body-sm text-on-surface-variant">
          No credential fields available for this platform.
        </p>
      )
  }
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function AdminBotsPage() {
  const [page, setPage] = useState(1)
  const [searchQuery, setSearchQuery] = useState('')
  const debouncedSearch = useDebounce(searchQuery, 300)

  const [prevSearch, setPrevSearch] = useState(debouncedSearch)
  if (debouncedSearch !== prevSearch) {
    setPrevSearch(debouncedSearch)
    setPage(1)
  }

  const { bots, total, stats, isLoading, error, refetch } = useAdminBots(
    page,
    10,
    debouncedSearch,
  )

  const activeBots = stats?.activeBots ?? 0
  const totalBots = stats?.totalBots ?? 0

  // ── Delete dialog ───────────────────────────────────────────────────────────
  const [deleteTarget, setDeleteTarget] = useState<AdminBotItemDto | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const openDeleteDialog = (bot: AdminBotItemDto) => {
    setDeleteTarget(bot)
    setDeleteError(null)
  }
  const closeDeleteDialog = () => {
    if (isDeleting) return
    setDeleteTarget(null)
    setDeleteError(null)
  }
  const handleDeleteBot = async (): Promise<void> => {
    if (!deleteTarget) return
    setIsDeleting(true)
    setDeleteError(null)
    try {
      await adminService.deleteBot(deleteTarget.userId, deleteTarget.sessionId)
      setDeleteTarget(null)
      void refetch()
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to delete bot session',
      )
    } finally {
      setIsDeleting(false)
    }
  }

  // ── Credentials dialog ──────────────────────────────────────────────────────
  const [credsTarget, setCredsTarget] = useState<AdminBotItemDto | null>(null)
  const [credsData, setCredsData] = useState<BotCredentials | null>(null)
  const [credsLoading, setCredsLoading] = useState(false)
  const [credsError, setCredsError] = useState<string | null>(null)

  const openCredsDialog = async (bot: AdminBotItemDto) => {
    setCredsTarget(bot)
    setCredsData(null)
    setCredsError(null)
    setCredsLoading(true)
    try {
      const res = await adminService.getBotCredentials(bot.userId, bot.sessionId)
      setCredsData(res.credentials)
    } catch (err) {
      setCredsError(
        err instanceof Error ? err.message : 'Failed to load credentials',
      )
    } finally {
      setCredsLoading(false)
    }
  }
  const closeCredsDialog = () => {
    if (credsLoading) return
    setCredsTarget(null)
    setCredsData(null)
    setCredsError(null)
  }

  // ── Bot Admins dialog ───────────────────────────────────────────────────────
  const [adminsTarget, setAdminsTarget] = useState<AdminBotItemDto | null>(null)
  const [adminsLoading, setAdminsLoading] = useState(false)
  const [adminsError, setAdminsError] = useState<string | null>(null)
  const [adminsList, setAdminsList] = useState<string[]>([])
  const [newAdminId, setNewAdminId] = useState('')
  const [addingAdmin, setAddingAdmin] = useState(false)
  const [removingAdmin, setRemovingAdmin] = useState<string | null>(null)

  const openAdminsDialog = async (bot: AdminBotItemDto) => {
    setAdminsTarget(bot)
    setAdminsError(null)
    setNewAdminId('')
    setAdminsLoading(true)
    try {
      const res = await adminService.getBotAdmins(bot.userId, bot.sessionId)
      setAdminsList(res.admins)
    } catch (err) {
      setAdminsError(
        err instanceof Error ? err.message : 'Failed to load bot admins',
      )
    } finally {
      setAdminsLoading(false)
    }
  }
  const closeAdminsDialog = () => {
    if (adminsLoading || addingAdmin || removingAdmin !== null) return
    setAdminsTarget(null)
    setAdminsList([])
    setAdminsError(null)
    setNewAdminId('')
  }
  const handleAddAdmin = async (): Promise<void> => {
    if (!adminsTarget || !newAdminId.trim()) return
    setAddingAdmin(true)
    setAdminsError(null)
    try {
      await adminService.addBotAdmin(
        adminsTarget.userId,
        adminsTarget.sessionId,
        newAdminId.trim(),
      )
      setAdminsList((prev) =>
        prev.includes(newAdminId.trim())
          ? prev
          : [...prev, newAdminId.trim()].sort(),
      )
      setNewAdminId('')
    } catch (err) {
      setAdminsError(
        err instanceof Error ? err.message : 'Failed to add bot admin',
      )
    } finally {
      setAddingAdmin(false)
    }
  }
  const handleRemoveAdmin = async (adminId: string): Promise<void> => {
    if (!adminsTarget) return
    setRemovingAdmin(adminId)
    setAdminsError(null)
    try {
      await adminService.removeBotAdmin(
        adminsTarget.userId,
        adminsTarget.sessionId,
        adminId,
      )
      setAdminsList((prev) => prev.filter((a) => a !== adminId))
    } catch (err) {
      setAdminsError(
        err instanceof Error ? err.message : 'Failed to remove bot admin',
      )
    } finally {
      setRemovingAdmin(null)
    }
  }

  // ── Stop / Start ────────────────────────────────────────────────────────────
  const [actionTarget, setActionTarget] = useState<string | null>(null)

  const handleToggleBot = async (bot: AdminBotItemDto): Promise<void> => {
    const key = `${bot.userId}:${bot.sessionId}`
    setActionTarget(key)
    try {
      if (bot.isRunning) {
        await adminService.stopBot(bot.userId, bot.sessionId)
      } else {
        await adminService.startBot(bot.userId, bot.sessionId)
      }
      void refetch()
    } catch {
      // swallow — refetch will show real state
    } finally {
      setActionTarget(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Helmet>
        <title>Bot Sessions · Pika-Bot Admin</title>
      </Helmet>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-headline-sm font-bold text-on-surface">
            Bot Sessions
          </h1>
          <p className="mt-1 text-body-md text-on-surface-variant">
            Sab registered sessions har platform pe — real-time control.
          </p>
        </div>
        {!isLoading && (
          <Badge
            variant="tonal"
            color={activeBots > 0 ? 'success' : 'default'}
            size="md"
            pill
            dot={activeBots > 0}
            className="shrink-0"
          >
            {searchQuery.trim()
              ? `${total} of ${totalBots} matched`
              : `${activeBots} / ${totalBots} running`}
          </Badge>
        )}
      </div>

      {error !== null && (
        <div className="rounded-xl bg-error-container text-on-error-container px-4 py-3 text-body-md">
          {error}
        </div>
      )}

      {/* Per-platform summary cards */}
      {(() => {
        const PLATFORM_STYLES: Record<string, { card: string; dot: string; label: string }> = {
          discord:             { card: 'bg-[#5865F2]/10 border-[#5865F2]/25', dot: 'bg-[#5865F2]', label: 'text-[#5865F2]' },
          telegram:            { card: 'bg-[#26A5E4]/10 border-[#26A5E4]/25', dot: 'bg-[#26A5E4]', label: 'text-[#26A5E4]' },
          'facebook-page':     { card: 'bg-[#1877F2]/10 border-[#1877F2]/25', dot: 'bg-[#1877F2]', label: 'text-[#1877F2]' },
          'facebook-messenger':{ card: 'bg-[#0084FF]/10 border-[#0084FF]/25', dot: 'bg-[#0084FF]', label: 'text-[#0084FF]' },
        }
        return (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(['discord', 'telegram', 'facebook-page', 'facebook-messenger'] as const).map((platform) => {
              const platTotal = stats?.platformDist?.[platform] ?? 0
              const platRunning = stats?.platformActiveDist?.[platform] ?? 0
              const style = PLATFORM_STYLES[platform]
              return (
                <div
                  key={platform}
                  className={cn('rounded-xl border p-4 flex flex-col gap-3', style.card)}
                >
                  <div className="flex items-center gap-2">
                    <div className={cn('h-2 w-2 rounded-full shrink-0', style.dot)} />
                    <span className={cn('text-label-sm font-semibold truncate', style.label)}>
                      {PLATFORM_LABELS[platform] ?? platform}
                    </span>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-on-surface">{platTotal}</p>
                    <p className="text-label-sm text-on-surface-variant mt-0.5">
                      {platRunning} running
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        )
      })()}

      <div className="bg-surface p-2 rounded-full">
        <Input
          placeholder="Search bot sessions by nickname, owner, or platform..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          leftIcon={<Search className="h-4 w-4 text-on-surface-variant" />}
          pill
        />
      </div>

      {!isLoading &&
      bots.length === 0 &&
      error === null &&
      totalBots === 0 &&
      !searchQuery.trim() ? (
        <EmptyState
          icon={Bot}
          title="No bot sessions"
          description="There are currently no registered bot sessions across any platform."
        />
      ) : (
        <>
          <Table.ScrollArea className="bg-surface">
            <Table.Root variant="glass" fullWidth>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Nickname</Table.Head>
                  <Table.Head>Owner</Table.Head>
                  <Table.Head>Platform</Table.Head>
                  <Table.Head>Prefix</Table.Head>
                  <Table.Head>Status</Table.Head>
                  <Table.Head align="right">Actions</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {isLoading && <Table.Loading colSpan={6} rows={4} />}
                {!isLoading &&
                  bots.map((session) => {
                    const key = `${session.userId}:${session.sessionId}`
                    const isToggling = actionTarget === key
                    return (
                      <Table.Row key={key}>
                        <Table.Cell className="font-medium">
                          {session.nickname}
                        </Table.Cell>
                        <Table.Cell>
                          {session.userName || session.userEmail ? (
                            <div className="flex flex-col min-w-0">
                              <span className="font-medium text-on-surface truncate">
                                {session.userName || 'Unknown User'}
                              </span>
                              <span className="text-label-sm text-on-surface-variant truncate">
                                {session.userEmail}
                              </span>
                            </div>
                          ) : (
                            <span className="text-on-surface-variant text-label-sm font-mono">
                              {session.userId}
                            </span>
                          )}
                        </Table.Cell>
                        <Table.Cell>
                          <span className="font-medium">
                            {PLATFORM_LABELS[session.platform] ??
                              session.platform}
                          </span>
                        </Table.Cell>
                        <Table.Cell className="font-mono text-on-surface-variant">
                          {session.prefix}
                        </Table.Cell>
                        <Table.Cell>
                          <Badge
                            variant="tonal"
                            color={session.isRunning ? 'success' : 'default'}
                            size="sm"
                            dot
                            pill
                          >
                            {session.isRunning ? 'Running' : 'Stopped'}
                          </Badge>
                        </Table.Cell>
                        <Table.Cell align="right">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {/* Stop / Start */}
                            <Button
                              variant="tonal"
                              color={session.isRunning ? 'warning' : 'success'}
                              size="xs"
                              isLoading={isToggling}
                              disabled={isToggling}
                              onClick={() => void handleToggleBot(session)}
                              title={
                                session.isRunning ? 'Stop bot' : 'Start bot'
                              }
                            >
                              {!isToggling &&
                                (session.isRunning ? (
                                  <Square className="h-3 w-3" />
                                ) : (
                                  <Play className="h-3 w-3" />
                                ))}
                              {session.isRunning ? 'Stop' : 'Start'}
                            </Button>

                            {/* Credentials */}
                            <Button
                              variant="tonal"
                              color="secondary"
                              size="xs"
                              onClick={() => void openCredsDialog(session)}
                              title="View decrypted credentials"
                            >
                              <Eye className="h-3 w-3" />
                              Creds
                            </Button>

                            {/* Bot Admins */}
                            <Button
                              variant="tonal"
                              color="primary"
                              size="xs"
                              onClick={() => void openAdminsDialog(session)}
                              title="Manage bot admins"
                            >
                              <ShieldPlus className="h-3 w-3" />
                              Admins
                            </Button>

                            {/* Delete */}
                            <Button
                              variant="tonal"
                              color="error"
                              size="xs"
                              onClick={() => openDeleteDialog(session)}
                            >
                              Delete
                            </Button>
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    )
                  })}
                {!isLoading &&
                  bots.length === 0 &&
                  (totalBots > 0 || searchQuery.trim() !== '') && (
                    <Table.Empty
                      colSpan={6}
                      message={
                        searchQuery.trim()
                          ? `No bot sessions match "${searchQuery}"`
                          : 'No bot sessions found.'
                      }
                    />
                  )}
              </Table.Body>
            </Table.Root>
          </Table.ScrollArea>
          {total > 0 && (
            <Table.Pagination
              currentPage={page}
              totalItems={total}
              itemsPerPage={10}
              onPageChange={setPage}
            />
          )}
        </>
      )}

      {/* ── Delete dialog ────────────────────────────────────────────────────── */}
      <Dialog.Root
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeDeleteDialog()
        }}
        closeOnEsc={!isDeleting}
        closeOnOverlayClick={!isDeleting}
      >
        <Dialog.Positioner position="center">
          <Dialog.Backdrop />
          <Dialog.Content size="sm">
            <Dialog.Header>
              <Dialog.Title>Delete Bot Session</Dialog.Title>
              <Dialog.CloseTrigger />
            </Dialog.Header>
            <Dialog.Body>
              <p className="text-body-md text-on-surface-variant mb-4">
                Are you sure you want to permanently delete{' '}
                <span className="font-semibold text-on-surface">
                  {deleteTarget?.nickname}
                </span>{' '}
                owned by{' '}
                <span className="font-semibold text-on-surface">
                  {deleteTarget?.userName ??
                    deleteTarget?.userEmail ??
                    deleteTarget?.userId}{' '}
                  ({deleteTarget?.userEmail})
                </span>
                ? This action cannot be undone and removes all associated data.
              </p>
              {deleteError !== null && (
                <div className="mt-3">
                  <Alert
                    variant="tonal"
                    color="error"
                    title={deleteError}
                    size="sm"
                  />
                </div>
              )}
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <Button
                  variant="text"
                  color="neutral"
                  size="sm"
                  disabled={isDeleting}
                >
                  Cancel
                </Button>
              </Dialog.CloseTrigger>
              <Button
                className="!bg-[rgb(var(--light-color-error))] !text-[rgb(var(--light-color-surface))]"
                size="sm"
                onClick={() => void handleDeleteBot()}
                isLoading={isDeleting}
                disabled={isDeleting}
              >
                Yes, Delete Bot
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>

      {/* ── Credentials dialog ───────────────────────────────────────────────── */}
      <Dialog.Root
        open={credsTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeCredsDialog()
        }}
        closeOnEsc={!credsLoading}
        closeOnOverlayClick={!credsLoading}
      >
        <Dialog.Positioner position="center">
          <Dialog.Backdrop />
          <Dialog.Content size="md">
            <Dialog.Header>
              <Dialog.Title>
                Credentials —{' '}
                <span className="text-primary">{credsTarget?.nickname}</span>
              </Dialog.Title>
              <Dialog.CloseTrigger />
            </Dialog.Header>
            <Dialog.Body>
              {credsLoading && (
                <p className="text-body-md text-on-surface-variant">
                  Loading credentials…
                </p>
              )}
              {credsError !== null && (
                <Alert
                  variant="tonal"
                  color="error"
                  title={credsError}
                  size="sm"
                />
              )}
              {credsData !== null && !credsLoading && (
                <div className="flex flex-col gap-4">
                  <Alert
                    variant="tonal"
                    color="warning"
                    title="Sensitive data — handle with care. Do not share these credentials."
                    size="sm"
                  />
                  {renderCredentialFields(credsData)}
                </div>
              )}
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <Button variant="tonal" color="neutral" size="sm">
                  Close
                </Button>
              </Dialog.CloseTrigger>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>

      {/* ── Bot Admins dialog ────────────────────────────────────────────────── */}
      <Dialog.Root
        open={adminsTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeAdminsDialog()
        }}
        closeOnEsc={
          !adminsLoading && !addingAdmin && removingAdmin === null
        }
        closeOnOverlayClick={
          !adminsLoading && !addingAdmin && removingAdmin === null
        }
      >
        <Dialog.Positioner position="center">
          <Dialog.Backdrop />
          <Dialog.Content size="md">
            <Dialog.Header>
              <Dialog.Title>
                Bot Admins —{' '}
                <span className="text-primary">{adminsTarget?.nickname}</span>
              </Dialog.Title>
              <Dialog.CloseTrigger />
            </Dialog.Header>
            <Dialog.Body>
              {adminsError !== null && (
                <Alert
                  variant="tonal"
                  color="error"
                  title={adminsError}
                  size="sm"
                  className="mb-4"
                />
              )}
              {adminsLoading ? (
                <p className="text-body-md text-on-surface-variant">
                  Loading admins…
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {/* Existing admins list */}
                  {adminsList.length === 0 ? (
                    <p className="text-body-sm text-on-surface-variant">
                      No bot admins configured for this session.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {adminsList.map((adminId) => (
                        <li
                          key={adminId}
                          className="flex items-center justify-between gap-2 bg-surface-container rounded-lg px-3 py-2 border border-outline-variant"
                        >
                          <span className="font-mono text-body-sm text-on-surface break-all flex-1">
                            {adminId}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleRemoveAdmin(adminId)}
                            disabled={
                              removingAdmin !== null || addingAdmin
                            }
                            className="shrink-0 text-error hover:text-error/80 disabled:opacity-40 transition-colors p-1 rounded"
                            title="Remove bot admin"
                          >
                            {removingAdmin === adminId ? (
                              <span className="text-label-xs">…</span>
                            ) : (
                              <X className="h-4 w-4" />
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Add new admin */}
                  <div className="flex gap-2">
                    <Input
                      placeholder="Platform user ID (e.g. 1234567890)"
                      value={newAdminId}
                      onChange={(e) => setNewAdminId(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleAddAdmin()
                      }}
                      className="flex-1"
                    />
                    <Button
                      variant="tonal"
                      color="primary"
                      size="sm"
                      onClick={() => void handleAddAdmin()}
                      isLoading={addingAdmin}
                      disabled={addingAdmin || !newAdminId.trim()}
                    >
                      Add
                    </Button>
                  </div>
                </div>
              )}
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <Button
                  variant="tonal"
                  color="neutral"
                  size="sm"
                  disabled={adminsLoading || addingAdmin || removingAdmin !== null}
                >
                  Done
                </Button>
              </Dialog.CloseTrigger>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Dialog.Root>
    </div>
  )
}
