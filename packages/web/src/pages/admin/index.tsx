import { Helmet } from '@dr.pogodin/react-helmet'
import React, { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Lock, Users, Bot, ShieldCheck, ArrowLeft } from 'lucide-react'
import Button from '@/components/ui/buttons/Button'
import { Field } from '@/components/ui/forms/Field'
import PasswordInput from '@/components/ui/forms/PasswordInput'
import Alert from '@/components/ui/feedback/Alert'
import { ROUTES } from '@/constants/routes.constants'
import { useAdminAuth } from '@/contexts/AdminAuthContext'

const CREATOR_EMAIL = 'admin@pikabot.local'

const FEATURES = [
  { icon: Users, label: 'User Management', desc: 'Register kiye users manage karo' },
  { icon: Bot, label: 'Bot Sessions', desc: 'Sab bots monitor aur control karo' },
  { icon: ShieldCheck, label: 'System Control', desc: 'Admins aur settings configure karo' },
]

export default function AdminLoginPage() {
  const navigate = useNavigate()
  const { login } = useAdminAuth()

  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password.trim()) {
      setError('Password required hai.')
      return
    }
    setError(null)
    setIsLoading(true)
    try {
      await login(CREATOR_EMAIL, password)
      navigate(ROUTES.ADMIN.DASHBOARD)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Galat password. Dobara try karo.',
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex bg-surface-container-highest">
      <Helmet>
        <title>Creator Admin · Pika-Bot</title>
      </Helmet>

      {/* Left panel — branding */}
      <div className="hidden lg:flex flex-col justify-between w-[420px] shrink-0 bg-primary p-10 text-on-primary">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-on-primary/20 flex items-center justify-center">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <span className="text-title-md font-bold tracking-wide">PIKA-BOT ADMIN</span>
        </div>

        <div>
          <p className="text-display-sm font-bold leading-tight mb-4">
            Bot Creator<br />Dashboard
          </p>
          <p className="text-body-lg text-on-primary/75 mb-10">
            Apne sabhi bots, users aur platform settings yahan se manage karo.
          </p>
          <div className="flex flex-col gap-4">
            {FEATURES.map(({ icon: Icon, label, desc }) => (
              <div key={label} className="flex items-start gap-4">
                <div className="h-9 w-9 shrink-0 rounded-xl bg-on-primary/15 flex items-center justify-center mt-0.5">
                  <Icon className="h-4.5 w-4.5" />
                </div>
                <div>
                  <p className="text-label-lg font-semibold">{label}</p>
                  <p className="text-body-sm text-on-primary/70">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-label-sm text-on-primary/50">
          Pika-Bot — Write once. Deploy everywhere.
        </p>
      </div>

      {/* Right panel — login form */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm flex flex-col gap-7">

          {/* Mobile brand */}
          <div className="flex lg:hidden items-center gap-2 text-primary">
            <ShieldCheck className="h-6 w-6" />
            <span className="text-title-md font-bold">Pika-Bot Admin</span>
          </div>

          <div>
            <h1 className="text-headline-sm font-bold text-on-surface">
              Admin Panel Login
            </h1>
            <p className="mt-1.5 text-body-md text-on-surface-variant">
              Sirf bot creator access kar sakta hai.
            </p>
          </div>

          {/* Login card */}
          <div className="rounded-2xl bg-surface shadow-elevation-2 p-6 flex flex-col gap-5 border border-outline-variant/50">
            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="flex flex-col gap-4"
            >
              {/* Logged-in-as indicator */}
              <div className="rounded-xl bg-primary/8 border border-primary/20 px-4 py-3 flex items-center gap-3">
                <div className="h-8 w-8 shrink-0 rounded-full bg-primary flex items-center justify-center text-on-primary">
                  <span className="text-label-md font-bold">A</span>
                </div>
                <div className="min-w-0">
                  <p className="text-label-sm text-on-surface-variant">Login hoga as</p>
                  <p className="text-label-md font-semibold text-primary font-mono truncate">
                    {CREATOR_EMAIL}
                  </p>
                </div>
              </div>

              <Field.Root invalid={!!error} required>
                <Field.Label>Admin Password</Field.Label>
                <PasswordInput
                  placeholder="Apna admin password daalo"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    if (error) setError(null)
                  }}
                  autoComplete="current-password"
                  autoFocus
                />
              </Field.Root>

              {error && (
                <Alert
                  variant="tonal"
                  color="error"
                  title="Access Denied"
                  message={error}
                />
              )}

              <Button
                type="submit"
                variant="filled"
                color="primary"
                size="md"
                fullWidth
                isLoading={isLoading}
              >
                <Lock className="h-4 w-4 mr-1" />
                Admin Panel Kholo
              </Button>
            </form>

            <div className="border-t border-outline-variant pt-4">
              <Link
                to={ROUTES.HOME}
                className="flex items-center gap-2 text-label-md text-on-surface-variant hover:text-on-surface transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                Wapas Main App Pe
              </Link>
            </div>
          </div>

          <p className="text-center text-label-sm text-on-surface-variant">
            Yeh panel sirf bot creator ke liye restricted hai.
          </p>
        </div>
      </div>
    </div>
  )
}
