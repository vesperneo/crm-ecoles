import { notFound } from 'next/navigation'
import { direction, type Locale } from '@/lib/schools'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { LocaleSwitch } from '../locale-switch'
import { LoginForm } from './login-form'

const messages = { fr, ar }

export function generateStaticParams() {
  return [{ locale: 'fr' }, { locale: 'ar' }]
}

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

export default async function LoginPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale]

  return (
    <main
      dir={direction(locale)}
      lang={locale}
      className="flex min-h-dvh flex-col bg-background px-4 py-6 text-foreground sm:px-6 sm:py-10"
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex justify-end">
          <LocaleSwitch
            locale={locale}
            paths={{ fr: '/fr/login', ar: '/ar/login' }}
            label={t.login.language}
          />
        </div>

        <div className="flex flex-1 flex-col justify-center py-8">
          <div className="mb-6 flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary font-heading text-lg font-semibold text-on-primary"
            >
              C
            </span>
            <div className="min-w-0">
              <p className="font-heading text-sm font-semibold uppercase tracking-[0.18em] text-primary">
                {t.app.name}
              </p>
              <p className="text-sm text-muted-foreground">{t.app.tagline}</p>
            </div>
          </div>

          <LoginForm locale={locale} />
        </div>
      </div>
    </main>
  )
}
