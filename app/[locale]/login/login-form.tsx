'use client'

import { createBrowserClient } from '@supabase/ssr'
import { useRouter } from 'next/navigation'
import { useMemo, useState, type FormEvent } from 'react'
import { EyeIcon, EyeOffIcon } from '@/components/icons'
import type { Locale } from '@/lib/schools'
import { buttonClass, errorNoteClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'

const messages = { fr, ar }

export function LoginForm({ locale }: { locale: Locale }) {
  const t = messages[locale]
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    if (!url || !key) throw new Error('Supabase browser configuration is missing')
    return createBrowserClient(url, key)
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (signInError) {
        setError(t.login.invalid)
        return
      }
      router.push(`/${locale}/schools`)
      router.refresh()
    } catch {
      setError(t.login.genericError)
    } finally {
      setSubmitting(false)
    }
  }

  const errorDescribedBy = error ? 'login-error' : undefined

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm">
      <div aria-hidden="true" className="h-1.5 bg-primary" />
      <div className="p-6 sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t.login.title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.login.subtitle}</p>

        <form
          onSubmit={handleSubmit}
          aria-busy={submitting}
          className="mt-6 space-y-5"
        >
          <div className="space-y-2">
            <label htmlFor="email" className={labelClass}>
              {t.login.email}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={errorDescribedBy}
              className={inputClass}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="password" className={labelClass}>
              {t.login.password}
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={errorDescribedBy}
                className={`${inputClass} pe-12`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={
                  showPassword ? t.login.hidePassword : t.login.showPassword
                }
                aria-pressed={showPassword}
                className="absolute inset-y-0 end-0 flex w-11 cursor-pointer items-center justify-center rounded-e-lg text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                {showPassword ? (
                  <EyeOffIcon className="size-5" />
                ) : (
                  <EyeIcon className="size-5" />
                )}
              </button>
            </div>
          </div>

          {error ? (
            <p id="login-error" role="alert" className={errorNoteClass}>
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className={buttonClass}
          >
            {submitting ? (
              <span
                aria-hidden="true"
                className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
              />
            ) : null}
            {submitting ? t.login.submitting : t.login.submit}
          </button>
        </form>
      </div>
    </section>
  )
}
