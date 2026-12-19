import { notFound } from 'next/navigation'
import { direction, type Locale } from '@/lib/schools'
import { LoginForm } from './login-form'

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

  return (
    <main
      dir={direction(locale)}
      lang={locale}
      className="flex min-h-screen items-center justify-center bg-zinc-50 px-6 py-12 dark:bg-black"
    >
      <LoginForm locale={locale} />
    </main>
  )
}
