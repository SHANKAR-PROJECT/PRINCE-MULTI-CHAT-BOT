import { useState } from 'react'
import { Field } from '@/components/ui/forms/Field'
import Input from '@/components/ui/forms/Input'
import Textarea from '@/components/ui/forms/Textarea'
import type { Platform } from '@/features/users/dtos/bot.dto'
import { Platforms } from '@/constants/platform.constants'

// Unified schema covering all platform credentials required during both creation and edits
export interface PlatformFields {
  discordToken: string
  discordClientId: string
  telegramToken: string
  fbPageAccessToken: string
  fbPageId: string
  appstate: string
  whatsappPhoneNumber: string
}

export interface PlatformFieldInputsProps {
  platform: Platform | string
  fields: PlatformFields
  onChange: (key: keyof PlatformFields, value: string) => void
}

type FbLoginTab = 'appstate' | 'cookies'

/**
 * Shared component rendering the correct credential inputs based on the selected platform.
 * Prevents UI divergence between the 'Create New Bot' wizard and the 'Bot Settings' tab.
 *
 * Facebook Messenger supports two login methods:
 *   - Appstate JSON (classic fca-unofficial cookie blob)
 *   - Raw cookie string (semicolon-separated key=value pairs from browser devtools)
 */
export function PlatformFieldInputs({
  platform,
  fields,
  onChange,
}: PlatformFieldInputsProps) {
  const [fbTab, setFbTab] = useState<FbLoginTab>('appstate')

  const handleFbTabSwitch = (tab: FbLoginTab) => {
    if (tab === fbTab) return
    setFbTab(tab)
    // Clear the field when switching to avoid format mismatch
    onChange('appstate', '')
  }

  switch (platform) {
    case Platforms.Discord:
      return (
        <>
          <Field.Root>
            <Field.Label>Discord Token</Field.Label>
            <Input
              placeholder="Bot token from Discord Developer Portal"
              value={fields.discordToken}
              onChange={(e) => onChange('discordToken', e.target.value)}
            />
          </Field.Root>
        </>
      )

    case Platforms.Telegram:
      return (
        <Field.Root>
          <Field.Label>Telegram Token</Field.Label>
          <Input
            placeholder="Token from @BotFather"
            value={fields.telegramToken}
            onChange={(e) => onChange('telegramToken', e.target.value)}
          />
        </Field.Root>
      )

    case Platforms.FacebookPage:
      return (
        <>
          <Field.Root>
            <Field.Label>FB Page Access Token</Field.Label>
            <Input
              placeholder="Page access token from Meta for Developers"
              value={fields.fbPageAccessToken}
              onChange={(e) => onChange('fbPageAccessToken', e.target.value)}
            />
          </Field.Root>

          <Field.Root>
            <Field.Label>FB Page ID</Field.Label>
            <Input
              placeholder="Your Facebook Page numeric ID"
              value={fields.fbPageId}
              onChange={(e) => onChange('fbPageId', e.target.value)}
            />
          </Field.Root>
        </>
      )

    case Platforms.FacebookMessenger:
      return (
        <Field.Root>
          {/* Tab switcher */}
          <div className="flex gap-1 mb-2 border-b border-neutral-700">
            <button
              type="button"
              onClick={() => handleFbTabSwitch('appstate')}
              className={`px-3 py-1.5 text-sm font-medium rounded-t transition-colors ${
                fbTab === 'appstate'
                  ? 'bg-neutral-800 text-white border border-b-transparent border-neutral-600'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Appstate JSON
            </button>
            <button
              type="button"
              onClick={() => handleFbTabSwitch('cookies')}
              className={`px-3 py-1.5 text-sm font-medium rounded-t transition-colors ${
                fbTab === 'cookies'
                  ? 'bg-neutral-800 text-white border border-b-transparent border-neutral-600'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              Cookies String
            </button>
          </div>

          {fbTab === 'appstate' ? (
            <>
              <Field.Label>Appstate JSON</Field.Label>
              <Textarea
                placeholder={`Paste your Facebook appstate JSON here\nExample: [{"key":"c_user","value":"123...","domain":".facebook.com",...}]`}
                rows={6}
                value={fields.appstate}
                onChange={(e) => onChange('appstate', e.target.value)}
              />
              <p className="mt-1 text-xs text-neutral-400">
                Export using browser extensions like <em>c3c-ufc-appstate</em> or similar tools.
              </p>
            </>
          ) : (
            <>
              <Field.Label>Cookies String</Field.Label>
              <Textarea
                placeholder={`Paste your Facebook cookie string here\nExample: datr=abc123;c_user=61590467283335;xs=39:zHus...;sb=xyz;`}
                rows={6}
                value={fields.appstate}
                onChange={(e) => onChange('appstate', e.target.value)}
              />
              <p className="mt-1 text-xs text-neutral-400">
                Open Facebook in browser → DevTools (F12) → Application → Cookies → copy all as semicolon-separated string. Must include <code className="bg-neutral-800 px-1 rounded">c_user</code> and <code className="bg-neutral-800 px-1 rounded">xs</code>.
              </p>
            </>
          )}
        </Field.Root>
      )

    case Platforms.WhatsApp:
      return (
        <Field.Root>
          <Field.Label>WhatsApp phone number (optional)</Field.Label>
          <Input
            placeholder="+15551234567"
            value={fields.whatsappPhoneNumber}
            onChange={(e) => onChange('whatsappPhoneNumber', e.target.value)}
          />
          <p className="mt-1 text-xs text-neutral-400">
            Baileys is unofficial WhatsApp Web automation. A QR or pairing code will be shown after creation. Logout or account restrictions are possible.
          </p>
        </Field.Root>
      )

    default:
      return null
  }
}
