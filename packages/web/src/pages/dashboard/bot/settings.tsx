import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2, Lock, Bot, Venus, Mars } from 'lucide-react'
import Card from '@/components/ui/data-display/Card'
import Button from '@/components/ui/buttons/Button'
import { Field } from '@/components/ui/forms/Field'
import Input from '@/components/ui/forms/Input'
import Divider from '@/components/ui/layout/Divider'
import Dialog from '@/components/ui/overlay/Dialog'
import Alert from '@/components/ui/feedback/Alert'
import { useBotUpdate } from '@/features/users/hooks/useBotUpdate'
import { useBotValidation } from '@/features/users/hooks/useBotValidation'
import type { PlatformCredentials } from '@/features/users/dtos/bot.dto'
import type { BotPersonaDto, BotGender } from '@/features/users/dtos/bot.dto'
import {
  PlatformFieldInputs,
  type PlatformFields,
} from '@/features/users/components/PlatformFieldInputs'
import { VerificationStatusDisplay } from '@/features/users/components/VerificationStatusDisplay'
import { getPlatformLabel } from '@/utils/bot.util'
import { botService } from '@/features/users/services/bot.service'
import { useSnackbar } from '@/contexts/SnackbarContext'
import { Platforms } from '@/constants/platform.constants'
import { useBotContext } from '@/features/users/components/DashboardBotLayout'

interface FormState {
  botNickname: string
  botPrefix: string
  botAdmins: string[]
  botPremiums: string[]
  platform: string
  platformFields: PlatformFields
}

/**
 * Settings Page — /dashboard/bot/settings?id=xxx
 * Handles bot property updates and dangerous actions.
 */
export default function BotSettingsPage() {
  const { bot, setBot, isActive } = useBotContext()
  const { updateBot, isLoading, error } = useBotUpdate()
  const [savePhase, setSavePhase] = useState<'idle' | 'clearing' | 'saving'>(
    'idle',
  )
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [whatsappAuth, setWhatsappAuth] = useState<{
    attemptId: string
    status: string
    qr?: string
    pairingCode?: string
    error?: string
  } | null>(null)
  const [whatsappPairingPhone, setWhatsappPairingPhone] = useState('')
  const [whatsappLinkError, setWhatsappLinkError] = useState<string | null>(null)
  const [isRequestingPairing, setIsRequestingPairing] = useState(false)
  const [isStartingWhatsApp, setIsStartingWhatsApp] = useState(false)
  const whatsappAuthHint = (() => {
    switch (whatsappAuth?.status) {
      case 'qr':
        return 'QR ready hai. WhatsApp → Linked devices se scan karo; pairing code button bhi ab available hai.'
      case 'pairing':
        return 'Pairing code ready hai. WhatsApp me “Link with phone number” kholkar code enter karo.'
      case 'linked':
        return 'WhatsApp account link ho gaya hai.'
      case 'logged-out':
        return 'WhatsApp ne saved session logout kar diya. Naya QR scan karke dobara link karo.'
      case 'error':
        return whatsappAuth.error ?? 'WhatsApp login attempt fail hua. Render logs check karo.'
      case 'waiting':
        return whatsappAuth.error
          ? 'WhatsApp connection retry ho raha hai. Abhi naya QR/pairing code ready nahi; status “QR” hone tak pairing request wait karegi.'
          : 'WhatsApp login connection ka wait ho raha hai. QR/pairing code tabhi use karo jab status “QR” dikhaye.'
      default:
        return 'WhatsApp login status load ho raha hai.'
    }
  })()

  const navigate = useNavigate()
  const {
    status: verificationStatus,
    validate,
    reset: resetVerification,
  } = useBotValidation()
  const { snackbar, setPosition } = useSnackbar()

  const [form, setForm] = useState<FormState>({
    botNickname: bot.nickname,
    botPrefix: bot.prefix,
    botAdmins: bot.admins?.length > 0 ? bot.admins : [''],
    botPremiums: bot.premiums?.length > 0 ? bot.premiums : [''],
    platform: bot.credentials.platform,
    platformFields: {
      discordToken:
        bot.credentials.platform === Platforms.Discord
          ? bot.credentials.discordToken
          : '',
      discordClientId:
        bot.credentials.platform === Platforms.Discord
          ? (bot.credentials.discordClientId ?? '')
          : '',
      telegramToken:
        bot.credentials.platform === Platforms.Telegram
          ? bot.credentials.telegramToken
          : '',
      fbPageAccessToken:
        bot.credentials.platform === Platforms.FacebookPage
          ? bot.credentials.fbAccessToken
          : '',
      fbPageId:
        bot.credentials.platform === Platforms.FacebookPage
          ? bot.credentials.fbPageId
          : '',
      appstate:
        bot.credentials.platform === Platforms.FacebookMessenger
          ? bot.credentials.appstate
          : '',
      whatsappPhoneNumber:
        bot.credentials.platform === Platforms.WhatsApp
          ? (bot.credentials.phoneNumber ?? '')
          : '',
    },
  })

  // ── Bot Persona state ──────────────────────────────────────────────────────

  const [persona, setPersona] = useState<BotPersonaDto>({
    botGender: 'MALE',
    botPersonaNickname: '',
    femaleAdminIds: [],
  })
  const [personaLoading, setPersonaLoading] = useState(true)
  const [personaSaving, setPersonaSaving] = useState(false)
  const [personaError, setPersonaError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setPersonaLoading(true)
    botService
      .getPersona(bot.sessionId)
      .then((data) => {
        if (!cancelled) setPersona(data)
      })
      .catch(() => {
        if (!cancelled) setPersonaError('Failed to load persona settings')
      })
      .finally(() => {
        if (!cancelled) setPersonaLoading(false)
      })
    return () => { cancelled = true }
  }, [bot.sessionId])

  useEffect(() => {
    if (bot.credentials.platform !== Platforms.WhatsApp) return
    let cancelled = false
    let timer: number | undefined

    const poll = async () => {
      try {
        const auth = await botService.getWhatsAppAuth(bot.sessionId)
        if (cancelled) return
        setWhatsappAuth(auth)
        setWhatsappLinkError(null)
        if (!['linked', 'logged-out', 'error'].includes(auth.status)) {
          timer = window.setTimeout(() => void poll(), 3000)
        }
      } catch (pollError) {
        if (cancelled) return
        setWhatsappLinkError(
          pollError instanceof Error ? pollError.message : 'Could not load WhatsApp QR',
        )
        timer = window.setTimeout(() => void poll(), 5000)
      }
    }

    void poll()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [bot.credentials.platform, bot.sessionId])

  const handleWhatsAppPairing = async () => {
    if (!whatsappAuth?.attemptId || !whatsappPairingPhone.trim()) return
    setIsRequestingPairing(true)
    setWhatsappLinkError(null)
    try {
      const result = await botService.requestWhatsAppPairingCode(
        bot.sessionId,
        whatsappAuth.attemptId,
        whatsappPairingPhone.trim(),
      )
      setWhatsappAuth((current) =>
        current
          ? { ...current, pairingCode: result.pairingCode, status: 'pairing' }
          : current,
      )
    } catch (pairingError) {
      setWhatsappLinkError(
        pairingError instanceof Error ? pairingError.message : 'Pairing code unavailable',
      )
    } finally {
      setIsRequestingPairing(false)
    }
  }

  const handleStartWhatsApp = async () => {
    setIsStartingWhatsApp(true)
    setWhatsappLinkError(null)
    try {
      await botService.startBot(bot.sessionId)
    } catch (startError) {
      setWhatsappLinkError(
        startError instanceof Error ? startError.message : 'Could not start WhatsApp link',
      )
    } finally {
      setIsStartingWhatsApp(false)
    }
  }

  const handleGenderChange = (g: BotGender) => {
    setPersona((prev) => ({ ...prev, botGender: g }))
  }

  const handleNicknameChange = (val: string) => {
    setPersona((prev) => ({ ...prev, botPersonaNickname: val }))
  }

  const handleFemaleAdminChange = (index: number, value: string) => {
    setPersona((prev) => {
      const ids = [...prev.femaleAdminIds]
      ids[index] = value
      return { ...prev, femaleAdminIds: ids }
    })
  }

  const handleAddFemaleAdmin = () => {
    setPersona((prev) => ({
      ...prev,
      femaleAdminIds: [...prev.femaleAdminIds, ''],
    }))
  }

  const handleRemoveFemaleAdmin = (index: number) => {
    setPersona((prev) => ({
      ...prev,
      femaleAdminIds: prev.femaleAdminIds.filter((_, i) => i !== index),
    }))
  }

  const handleSavePersona = async () => {
    setPersonaSaving(true)
    setPersonaError(null)
    try {
      const updated = await botService.updatePersona(bot.sessionId, {
        botGender: persona.botGender,
        botPersonaNickname: persona.botPersonaNickname.trim(),
        femaleAdminIds: persona.femaleAdminIds
          .map((id) => id.trim())
          .filter((id) => id !== ''),
      })
      setPersona(updated)
      setPosition('bottom-right')
      snackbar({
        message: 'Bot persona saved successfully.',
        color: 'success',
        duration: 4000,
      })
    } catch {
      setPersonaError('Failed to save persona settings')
    } finally {
      setPersonaSaving(false)
    }
  }

  // ── Field handlers ────────────────────────────────────────────────────────

  const handleTopField = (
    key: keyof Omit<
      FormState,
      'botAdmins' | 'botPremiums' | 'platform' | 'platformFields'
    >,
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const handleAdminChange = (index: number, value: string) => {
    setForm((prev) => {
      const admins = [...prev.botAdmins]
      admins[index] = value
      return { ...prev, botAdmins: admins }
    })
  }

  const handleAddAdmin = () => {
    setForm((prev) => ({ ...prev, botAdmins: [...prev.botAdmins, ''] }))
  }

  const handleRemoveAdmin = (index: number) => {
    setForm((prev) => ({
      ...prev,
      botAdmins:
        prev.botAdmins.length > 1
          ? prev.botAdmins.filter((_, i) => i !== index)
          : prev.botAdmins,
    }))
  }

  const handlePremiumChange = (index: number, value: string) => {
    setForm((prev) => {
      const premiums = [...prev.botPremiums]
      premiums[index] = value
      return { ...prev, botPremiums: premiums }
    })
  }

  const handleAddPremium = () => {
    setForm((prev) => ({ ...prev, botPremiums: [...prev.botPremiums, ''] }))
  }

  const handleRemovePremium = (index: number) => {
    setForm((prev) => ({
      ...prev,
      botPremiums:
        prev.botPremiums.length > 1
          ? prev.botPremiums.filter((_, i) => i !== index)
          : prev.botPremiums,
    }))
  }

  const handlePlatformField = (key: keyof PlatformFields, value: string) => {
    resetVerification()
    setForm((prev) => ({
      ...prev,
      platformFields: { ...prev.platformFields, [key]: value },
    }))
  }

  // ── Verification ──────────────────────────────────────────────────────────

  const canVerify = (() => {
    switch (form.platform) {
      case Platforms.Discord:
        return !!form.platformFields.discordToken
      case Platforms.Telegram:
        return !!form.platformFields.telegramToken
      case Platforms.FacebookPage:
        return (
          !!form.platformFields.fbPageAccessToken &&
          !!form.platformFields.fbPageId
        )
      case Platforms.FacebookMessenger:
        return !!form.platformFields.appstate.trim()
      case Platforms.WhatsApp:
        return !!form.platformFields.whatsappPhoneNumber.trim()
      default:
        return false
    }
  })()

  const handleVerify = () => {
    if (!form.platform || !canVerify) return
    let credentials: PlatformCredentials
    switch (form.platform) {
      case Platforms.Discord:
        credentials = {
          platform: Platforms.Discord,
          discordToken: form.platformFields.discordToken,
        }
        break
      case Platforms.Telegram:
        credentials = {
          platform: Platforms.Telegram,
          telegramToken: form.platformFields.telegramToken,
        }
        break
      case Platforms.FacebookPage:
        credentials = {
          platform: Platforms.FacebookPage,
          fbAccessToken: form.platformFields.fbPageAccessToken,
          fbPageId: form.platformFields.fbPageId,
        }
        break
      case Platforms.FacebookMessenger:
        credentials = {
          platform: Platforms.FacebookMessenger,
          appstate: form.platformFields.appstate,
        }
        break
      case Platforms.WhatsApp:
        credentials = {
          platform: Platforms.WhatsApp,
          phoneNumber: form.platformFields.whatsappPhoneNumber.trim() || undefined,
        }
        break
      default:
        return
    }
    validate(credentials)
  }

  const isFbPageWaiting =
    verificationStatus.phase === 'fbpage-webhook-pending' ||
    verificationStatus.phase === 'fbpage-otp-pending'

  // ── Save-guard ────────────────────────────────────────────────────────────

  const isCredentialsModified = (() => {
    if (form.platform === Platforms.Discord)
      return (
        form.platformFields.discordToken !==
        (bot.credentials.platform === Platforms.Discord
          ? bot.credentials.discordToken
          : '')
      )
    if (form.platform === Platforms.Telegram)
      return (
        form.platformFields.telegramToken !==
        (bot.credentials.platform === Platforms.Telegram
          ? bot.credentials.telegramToken
          : '')
      )
    if (form.platform === Platforms.FacebookPage)
      return (
        form.platformFields.fbPageAccessToken !==
          (bot.credentials.platform === Platforms.FacebookPage
            ? bot.credentials.fbAccessToken
            : '') ||
        form.platformFields.fbPageId !==
          (bot.credentials.platform === Platforms.FacebookPage
            ? bot.credentials.fbPageId
            : '')
      )
    if (form.platform === Platforms.FacebookMessenger)
      return (
        form.platformFields.appstate !==
        (bot.credentials.platform === Platforms.FacebookMessenger
          ? bot.credentials.appstate
          : '')
      )
    if (form.platform === Platforms.WhatsApp)
      return (
        form.platformFields.whatsappPhoneNumber !==
        (bot.credentials.platform === Platforms.WhatsApp
          ? (bot.credentials.phoneNumber ?? '')
          : '')
      )
    return false
  })()

  const isFbPage = form.platform === Platforms.FacebookPage

  // Block save if user clears all inputs for platforms that require an admin
  const hasValidAdmins = isFbPage || form.botAdmins.some((a) => a.trim() !== '')

  const disableSave =
    savePhase !== 'idle' ||
    isLoading ||
    (isCredentialsModified && verificationStatus.phase !== 'success') ||
    !hasValidAdmins

  // ── Submit ────────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    let credentials: PlatformCredentials
    switch (form.platform) {
      case Platforms.Discord:
        credentials = {
          platform: Platforms.Discord,
          discordToken: form.platformFields.discordToken,
          discordClientId: form.platformFields.discordClientId,
        }
        break
      case Platforms.Telegram:
        credentials = {
          platform: Platforms.Telegram,
          telegramToken: form.platformFields.telegramToken,
        }
        break
      case Platforms.FacebookPage:
        credentials = {
          platform: Platforms.FacebookPage,
          fbAccessToken: form.platformFields.fbPageAccessToken,
          fbPageId: form.platformFields.fbPageId,
        }
        break
      case Platforms.FacebookMessenger:
        credentials = {
          platform: Platforms.FacebookMessenger,
          appstate: form.platformFields.appstate,
        }
        break
      case Platforms.WhatsApp:
        credentials = {
          platform: Platforms.WhatsApp,
          phoneNumber: form.platformFields.whatsappPhoneNumber.trim() || undefined,
        }
        break
      default:
        return
    }

    try {
      const isSlashPlatform =
        bot.credentials.platform === Platforms.Discord ||
        bot.credentials.platform === Platforms.Telegram

      if (
        isCredentialsModified &&
        bot.prefix === '/' &&
        isActive &&
        isSlashPlatform
      ) {
        setSavePhase('clearing')
        await updateBot(bot.sessionId, {
          botNickname: bot.nickname,
          botPrefix: '-',
          botAdmins: bot.admins,
          botPremiums: bot.premiums,
          credentials: bot.credentials,
        })
        await new Promise((resolve) => setTimeout(resolve, 2000))
      }

      setSavePhase('saving')
      const updated = await updateBot(bot.sessionId, {
        botNickname: form.botNickname,
        botPrefix: form.botPrefix,
        botAdmins: isFbPage
          ? []
          : form.botAdmins.filter((a) => a.trim() !== ''),
        botPremiums: isFbPage
          ? []
          : form.botPremiums.filter((p) => p.trim() !== ''),
        credentials,
      })

      setBot(updated)

      if (isCredentialsModified && isActive) {
        await botService.restartBot(bot.sessionId).catch(console.error)
        setPosition('bottom-right')
        snackbar({
          message: 'Bot settings saved and session reloaded successfully.',
          color: 'success',
          duration: 5000,
        })
      } else {
        setPosition('bottom-right')
        snackbar({
          message: 'Bot settings saved successfully.',
          color: 'success',
          duration: 4000,
        })
      }
    } catch {
      // Errors bubbled to UI via `error` state from useBotUpdate
    } finally {
      setSavePhase('idle')
    }
  }

  // ── Delete ─────────────────────────────────────────────────────────────────

  const handleDelete = async () => {
    setIsDeleting(true)
    setDeleteError(null)
    try {
      await botService.deleteBot(bot.sessionId)
      setPosition('bottom-right')
      snackbar({
        message: `"${bot.nickname}" has been permanently deleted.`,
        color: 'success',
        duration: 4000,
      })
      navigate('/dashboard')
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to delete bot',
      )
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-2xl mx-auto w-full">
      {bot.credentials.platform === Platforms.WhatsApp && (
        <Card.Root
          variant="elevated"
          shadowElevation={1}
          padding="md"
          className="border-primary/40"
        >
          <Card.Header>
            <div>
              <Card.Title as="h3">Link WhatsApp</Card.Title>
              <Card.Description>
                Scan the QR from WhatsApp → Linked devices, or request a pairing code.
              </Card.Description>
            </div>
          </Card.Header>

          <Alert
            variant="tonal"
            color="warning"
            title="Unofficial WhatsApp connection"
            message="Baileys uses WhatsApp Web automation. WhatsApp may log out or restrict the linked account."
          />

          <div className="mt-4 flex flex-col gap-3">
            {!isActive && (
              <Button
                variant="filled"
                color="primary"
                onClick={() => void handleStartWhatsApp()}
                isLoading={isStartingWhatsApp}
                disabled={isStartingWhatsApp}
              >
                Start WhatsApp Link
              </Button>
            )}
            {whatsappAuth?.qr && (
              <img
                src={whatsappAuth.qr}
                alt="WhatsApp login QR code"
                className="h-64 w-64 max-w-full self-center rounded-xl bg-white p-2"
              />
            )}
            {whatsappAuth?.pairingCode && (
              <p className="text-center text-2xl font-mono tracking-widest text-on-surface">
                {whatsappAuth.pairingCode}
              </p>
            )}
            <p className="text-center text-body-sm text-on-surface-variant">
              Status: {whatsappAuth?.status ?? 'Loading QR…'}
            </p>
            {whatsappAuth?.status !== 'linked' && (
              <p className="text-center text-body-sm text-on-surface-variant">
                {whatsappAuthHint}
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1">
                <Input
                  placeholder="+919876543210"
                  value={whatsappPairingPhone}
                  onChange={(event) => setWhatsappPairingPhone(event.target.value)}
                  aria-label="WhatsApp phone number"
                />
              </div>
              <Button
                variant="filled"
                color="primary"
                onClick={() => void handleWhatsAppPairing()}
                disabled={
                  !isActive ||
                  !whatsappAuth?.attemptId ||
                  whatsappAuth.status !== 'qr' ||
                  !whatsappPairingPhone.trim()
                }
                isLoading={isRequestingPairing}
              >
                Get Pairing Code
              </Button>
            </div>
            {(whatsappLinkError || whatsappAuth?.error) && (
              <p className="text-body-sm text-error">
                {whatsappLinkError ?? whatsappAuth?.error}
              </p>
            )}
          </div>
        </Card.Root>
      )}

      <Card.Root variant="elevated" shadowElevation={1} padding="md">
        <Card.Header>
          <div>
            <Card.Title as="h3">Bot Identity</Card.Title>
            <Card.Description>
              Display name, command prefix
              {isFbPage ? '' : ', and admin user IDs'}.
            </Card.Description>
          </div>
        </Card.Header>

        <div className="grid grid-cols-2 gap-4">
          <Field.Root required>
            <Field.Label>Nickname</Field.Label>
            <Input
              value={form.botNickname}
              onChange={(e) => handleTopField('botNickname', e.target.value)}
              placeholder="e.g. Prince E2EE Convo"
            />
          </Field.Root>

          <Field.Root required>
            <Field.Label>Prefix</Field.Label>
            <Input
              value={form.botPrefix}
              onChange={(e) => handleTopField('botPrefix', e.target.value)}
              placeholder="e.g. /"
            />
          </Field.Root>
        </div>

        <Divider spacing="md" />

        {isFbPage && (
          <div className="mb-2 mt-[-8px]">
            <Alert
              variant="tonal"
              color="info"
              title="Role Management"
              message="Admin and Premium IDs are not needed for Facebook Pages. Access is automatically and securely managed through your Meta Page roles using PSIDs."
            />
          </div>
        )}

        <div className={`flex flex-col gap-3 ${isFbPage ? 'opacity-60' : ''}`}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-label-md font-medium text-on-surface">
                Bot Admins
              </p>
              <p className="text-label-sm text-on-surface-variant mt-0.5">
                User IDs that have admin privileges
              </p>
            </div>
            <Button
              variant="text"
              color="primary"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={handleAddAdmin}
              disabled={isFbPage}
            >
              Add
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            {form.botAdmins.map((adminId, index) => (
              <div key={index} className="flex items-center gap-2">
                <div className="flex-1">
                  <Input
                    placeholder={`Admin user ID ${index + 1}`}
                    value={adminId}
                    onChange={(e) => handleAdminChange(index, e.target.value)}
                    disabled={isFbPage}
                  />
                </div>
                {form.botAdmins.length > 1 && (
                  <Button
                    variant="text"
                    color="error"
                    iconOnly
                    onClick={() => handleRemoveAdmin(index)}
                    leftIcon={<Trash2 className="h-4 w-4" />}
                    disabled={isFbPage}
                  />
                )}
              </div>
            ))}
          </div>
        </div>

        <Divider spacing="md" />

        <div className={`flex flex-col gap-3 ${isFbPage ? 'opacity-60' : ''}`}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-label-md font-medium text-on-surface">
                Bot Premiums
              </p>
              <p className="text-label-sm text-on-surface-variant mt-0.5">
                User IDs with premium command privileges
              </p>
            </div>
            <Button
              variant="text"
              color="primary"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={handleAddPremium}
              disabled={isFbPage}
            >
              Add
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            {form.botPremiums.map((premiumId, index) => (
              <div key={index} className="flex items-center gap-2">
                <div className="flex-1">
                  <Input
                    placeholder={`Premium user ID ${index + 1}`}
                    value={premiumId}
                    onChange={(e) => handlePremiumChange(index, e.target.value)}
                    disabled={isFbPage}
                  />
                </div>
                {form.botPremiums.length > 1 && (
                  <Button
                    variant="text"
                    color="error"
                    iconOnly
                    onClick={() => handleRemovePremium(index)}
                    leftIcon={<Trash2 className="h-4 w-4" />}
                    disabled={isFbPage}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </Card.Root>

      {/* ── Bot Persona Card ───────────────────────────────────────────────── */}
      <Card.Root variant="elevated" shadowElevation={1} padding="md">
        <Card.Header>
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-primary" />
            <div>
              <Card.Title as="h3">Bot Persona</Card.Title>
              <Card.Description>
                Set bot gender, a custom trigger name, and mark which admins are female.
              </Card.Description>
            </div>
          </div>
        </Card.Header>

        {personaLoading ? (
          <p className="text-body-sm text-on-surface-variant py-2">Loading persona…</p>
        ) : (
          <>
            {/* Gender selector */}
            <div className="flex flex-col gap-2">
              <p className="text-label-md font-medium text-on-surface">Bot Gender</p>
              <p className="text-label-sm text-on-surface-variant">
                Controls how the bot refers to itself (male/female grammar).
              </p>
              <div className="flex gap-3 mt-1">
                <button
                  type="button"
                  onClick={() => handleGenderChange('MALE')}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-label-md font-medium transition-all ${
                    persona.botGender === 'MALE'
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-outline-variant text-on-surface-variant hover:border-outline'
                  }`}
                >
                  <Mars className="h-4 w-4" />
                  Male (Ladka)
                </button>
                <button
                  type="button"
                  onClick={() => handleGenderChange('FEMALE')}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 text-label-md font-medium transition-all ${
                    persona.botGender === 'FEMALE'
                      ? 'border-tertiary bg-tertiary/10 text-tertiary'
                      : 'border-outline-variant text-on-surface-variant hover:border-outline'
                  }`}
                >
                  <Venus className="h-4 w-4" />
                  Female (Ladki)
                </button>
              </div>
              {persona.botGender === 'MALE' && (
                <p className="text-body-sm text-on-surface-variant mt-1">
                  Bot will say "karta hun", "tha", "gaya" — male grammar.
                </p>
              )}
              {persona.botGender === 'FEMALE' && (
                <p className="text-body-sm text-tertiary mt-1">
                  Bot will say "karti hun", "thi", "gayi" — female grammar.
                </p>
              )}
            </div>

            <Divider spacing="md" />

            {/* Persona nickname */}
            <Field.Root>
              <Field.Label>Custom Trigger Name (optional)</Field.Label>
              <Input
                value={persona.botPersonaNickname}
                onChange={(e) => handleNicknameChange(e.target.value)}
                placeholder="e.g. chika, giga, riya"
                maxLength={20}
              />
              <p className="mt-1.5 text-body-sm text-on-surface-variant">
                Users can say this name to trigger the bot — just like "pika" or "piku".
                Leave empty to disable.
              </p>
            </Field.Root>

            <Divider spacing="md" />

            {/* Female admin IDs */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-label-md font-medium text-on-surface flex items-center gap-1.5">
                    <Venus className="h-4 w-4 text-tertiary" />
                    Female Admin IDs
                  </p>
                  <p className="text-label-sm text-on-surface-variant mt-0.5">
                    Bot will address these admins as "Malkin / Ma'am / Madam" instead of "Boss / Sir".
                  </p>
                </div>
                <Button
                  variant="text"
                  color="primary"
                  size="sm"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={handleAddFemaleAdmin}
                >
                  Add
                </Button>
              </div>

              {persona.femaleAdminIds.length === 0 ? (
                <p className="text-body-sm text-on-surface-variant italic">
                  No female admins set — all admins get "Boss / Sir" treatment.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {persona.femaleAdminIds.map((uid, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <div className="flex-1">
                        <Input
                          placeholder={`Female admin UID ${index + 1}`}
                          value={uid}
                          onChange={(e) =>
                            handleFemaleAdminChange(index, e.target.value)
                          }
                        />
                      </div>
                      <Button
                        variant="text"
                        color="error"
                        iconOnly
                        onClick={() => handleRemoveFemaleAdmin(index)}
                        leftIcon={<Trash2 className="h-4 w-4" />}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {personaError && (
              <p className="text-body-sm text-error mt-2">{personaError}</p>
            )}

            <div className="flex justify-end mt-4">
              <Button
                variant="tonal"
                color="primary"
                isLoading={personaSaving}
                disabled={personaSaving}
                onClick={() => void handleSavePersona()}
              >
                Save Persona
              </Button>
            </div>
          </>
        )}
      </Card.Root>

      <Card.Root variant="elevated" shadowElevation={1} padding="md">
        <Card.Header>
          <div>
            <Card.Title as="h3">Platform Credentials</Card.Title>
            <Card.Description>
              Tokens used to connect this bot to its messaging platform.
            </Card.Description>
          </div>
        </Card.Header>

        <Field.Root>
          <Field.Label>Platform</Field.Label>
          <Input
            value={getPlatformLabel(form.platform)}
            readOnly
            disabled
            leftIcon={<Lock className="h-4 w-4" />}
          />
          <p className="mt-1.5 text-body-sm text-on-surface-variant">
            Platform cannot be changed after creation.
          </p>
        </Field.Root>

        <Divider spacing="md" />

        <div className="flex flex-col gap-4">
          <PlatformFieldInputs
            platform={form.platform}
            fields={form.platformFields}
            onChange={handlePlatformField}
          />
        </div>

        {verificationStatus.phase !== 'idle' && (
          <>
            <Divider spacing="md" />
            <VerificationStatusDisplay status={verificationStatus} />
          </>
        )}

        <div className="flex items-center justify-end mt-4">
          {verificationStatus.phase === 'success' ? (
            <Button variant="tonal" color="success" size="sm" disabled>
              Verified
            </Button>
          ) : isFbPageWaiting ? null : (
            <Button
              variant="tonal"
              color="primary"
              size="sm"
              onClick={handleVerify}
              disabled={!canVerify || verificationStatus.phase === 'validating'}
            >
              {verificationStatus.phase === 'validating'
                ? 'Verifying…'
                : 'Verify Credentials'}
            </Button>
          )}
        </div>
      </Card.Root>

      <div className="flex items-start gap-3">
        <div className="flex-1">
          {error && <p className="text-body-sm text-error">{error}</p>}
        </div>
        <Button
          variant="filled"
          color="primary"
          disabled={disableSave}
          isLoading={savePhase !== 'idle' || isLoading}
          onClick={() => void handleSubmit()}
        >
          {savePhase === 'clearing'
            ? 'Clearing old commands...'
            : 'Save Changes'}
        </Button>
      </div>

      <Divider spacing="lg" />

      <Card.Root
        variant="elevated"
        shadowElevation={1}
        padding="md"
        className="border-error/30 bg-error/5"
      >
        <Card.Header>
          <div>
            <Card.Title as="h3" className="text-error">
              Danger Zone
            </Card.Title>
            <Card.Description>
              Permanently delete this bot and all its associated data.
            </Card.Description>
          </div>
        </Card.Header>
        <div className="flex flex-col gap-4 mt-2">
          <Alert
            variant="tonal"
            color="error"
            title="Proceed with caution"
            message="Once you delete a bot, there is no going back. Please be certain."
          />
          <div className="flex justify-end">
            <Dialog.Root>
              <Dialog.Trigger asChild>
                <Button
                  size="sm"
                  className="!bg-[rgb(var(--light-color-error))] !text-[rgb(var(--light-color-surface))] w-full sm:w-auto"
                >
                  Delete Bot
                </Button>
              </Dialog.Trigger>
              <Dialog.Positioner position="center">
                <Dialog.Backdrop />
                <Dialog.Content size="sm">
                  <Dialog.Header>
                    <Dialog.Title>Delete Bot</Dialog.Title>
                    <Dialog.CloseTrigger />
                  </Dialog.Header>
                  <Dialog.Body>
                    <p>
                      Are you sure you want to permanently delete{' '}
                      <strong>{bot.nickname}</strong>? This action cannot be
                      undone.
                    </p>
                    {deleteError && (
                      <p className="mt-2 text-body-sm text-error">
                        {deleteError}
                      </p>
                    )}
                  </Dialog.Body>
                  <Dialog.Footer>
                    <Dialog.CloseTrigger asChild>
                      <Button variant="text" color="neutral">
                        Cancel
                      </Button>
                    </Dialog.CloseTrigger>
                    <Button
                      className="!bg-[rgb(var(--light-color-error))] !text-[rgb(var(--light-color-surface))]"
                      isLoading={isDeleting}
                      disabled={isDeleting}
                      onClick={() => void handleDelete()}
                    >
                      Yes, Delete Bot
                    </Button>
                  </Dialog.Footer>
                </Dialog.Content>
              </Dialog.Positioner>
            </Dialog.Root>
          </div>
        </div>
      </Card.Root>
    </div>
  )
}
