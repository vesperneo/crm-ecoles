import Link from 'next/link'
import type { Locale } from '@/lib/schools'

const labels: Record<Locale, string> = {
  fr: 'Français',
  ar: 'العربية',
}

export function LocaleSwitch({
  locale,
  paths,
  label,
}: {
  locale: Locale
  paths: Record<Locale, string>
  label: string
}) {
  return (
    <nav
      aria-label={label}
      className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1"
    >
      {(['fr', 'ar'] as const).map((code) => {
        const active = code === locale
        return (
          <Link
            key={code}
            href={paths[code]}
            hrefLang={code}
            lang={code}
            dir={code === 'ar' ? 'rtl' : 'ltr'}
            aria-current={active ? 'true' : undefined}
            className={
              active
                ? 'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md bg-primary px-3 text-xs font-semibold text-on-primary transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card'
                : 'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md px-3 text-xs font-medium text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card'
            }
          >
            {labels[code]}
          </Link>
        )
      })}
    </nav>
  )
}
