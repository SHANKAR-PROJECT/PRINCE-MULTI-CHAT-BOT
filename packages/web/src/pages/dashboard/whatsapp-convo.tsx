import { useMemo } from 'react'
import { Helmet } from '@dr.pogodin/react-helmet'
import { ArrowRight, Bot, Plus, Smartphone } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import Alert from '@/components/ui/feedback/Alert'
import Badge from '@/components/ui/data-display/Badge'
import Button from '@/components/ui/buttons/Button'
import Card from '@/components/ui/data-display/Card'
import Skeleton from '@/components/ui/feedback/Skeleton'
import { ROUTES } from '@/constants/routes.constants'
import { Platforms } from '@/constants/platform.constants'
import { useBotList } from '@/features/users/hooks/useBotList'
import { useBotStatus } from '@/features/users/hooks/useBotStatus'

export default function WhatsAppConvoPage() {
  const navigate = useNavigate()
  const { bots, isLoading, error } = useBotList()
  const whatsappBots = useMemo(
    () => bots.filter((bot) => bot.platform === Platforms.WhatsApp),
    [bots],
  )
  const statuses = useBotStatus(whatsappBots.map((bot) => bot.sessionId))

  return (
    <div className="flex flex-col gap-8">
      <Helmet>
        <title>WhatsApp Convo · Prince E2EE Convo</title>
      </Helmet>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#25D366]/15 text-[#128C7E] dark:text-[#25D366]">
              <Smartphone className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-headline-md font-semibold text-on-surface">
                WhatsApp Convo
              </h1>
              <p className="mt-1 text-body-md text-on-surface-variant">
                WhatsApp bot select karke messages, groups aur convo loop manage karo.
              </p>
            </div>
          </div>
        </div>
        <Button
          variant="outline"
          color="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => navigate(ROUTES.DASHBOARD.CREATE_NEW_BOT)}
        >
          Create WhatsApp Bot
        </Button>
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card.Root variant="elevated" padding="md">
            <Skeleton className="h-28 w-full" />
          </Card.Root>
          <Card.Root variant="elevated" padding="md">
            <Skeleton className="h-28 w-full" />
          </Card.Root>
        </div>
      )}

      {!isLoading && error && (
        <Alert variant="tonal" color="error" title="WhatsApp bots load nahi hue" message={error} />
      )}

      {!isLoading && !error && whatsappBots.length === 0 && (
        <Card.Root variant="outlined" padding="lg">
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#25D366]/15 text-[#128C7E] dark:text-[#25D366]">
              <Smartphone className="h-7 w-7" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-title-lg font-semibold text-on-surface">
                No WhatsApp bot yet
              </h2>
              <p className="mt-1 max-w-md text-body-md text-on-surface-variant">
                Pehle WhatsApp bot create karo, phir yahin se uska QR/pairing aur convo control karo.
              </p>
            </div>
            <Button
              variant="filled"
              color="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate(ROUTES.DASHBOARD.CREATE_NEW_BOT)}
            >
              Create WhatsApp Bot
            </Button>
          </div>
        </Card.Root>
      )}

      {!isLoading && whatsappBots.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {whatsappBots.map((bot) => {
            const isActive = statuses[bot.sessionId]?.active ?? false
            return (
              <Card.Root
                key={bot.sessionId}
                variant="elevated"
                padding="md"
                className="border border-[#25D366]/20"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#25D366]/15 text-[#128C7E] dark:text-[#25D366]">
                      <Bot className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-title-md font-semibold text-on-surface">
                        {bot.nickname}
                      </h2>
                      <p className="truncate text-label-sm text-on-surface-variant">
                        Prefix: {bot.prefix || 'none'}
                      </p>
                    </div>
                  </div>
                  <Badge variant="tonal" color={isActive ? 'success' : 'warning'}>
                    {isActive ? 'Online' : 'Offline'}
                  </Badge>
                </div>
                <Button
                  variant="tonal"
                  color="primary"
                  className="mt-5 w-full"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                  onClick={() =>
                    navigate(`${ROUTES.DASHBOARD.BOT_WHATSAPP}?id=${bot.sessionId}`)
                  }
                >
                  Open WhatsApp Convo
                </Button>
              </Card.Root>
            )
          })}
        </div>
      )}
    </div>
  )
}