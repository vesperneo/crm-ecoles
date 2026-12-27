import { notFound } from 'next/navigation'
import type { Locale } from '@/lib/schools'
import { cardClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { SchoolShell } from '../school-shell'
import { ImportForm } from './import-form'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

export default async function ImportPage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin

  const columns = [
    ['last_name', t.import.format.columns.last_name],
    ['first_name', t.import.format.columns.first_name],
    ['birth_date', t.import.format.columns.birth_date],
    ['cycle', t.import.format.columns.cycle],
    ['level', t.import.format.columns.level],
    ['email', t.import.format.columns.email],
  ] as const

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="import">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t.import.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.import.subtitle}
          </p>
        </header>

        <section className={cardClass}>
          <h3 className="text-lg font-semibold text-foreground">
            {t.import.format.title}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground">
            {t.import.format.description}
          </p>
          <table className="mt-4 w-full text-sm">
            <tbody className="divide-y divide-border">
              {columns.map(([column, description]) => (
                <tr key={column}>
                  <td className="py-2 pe-4 font-mono text-foreground">
                    {column}
                  </td>
                  <td className="py-2 text-muted-foreground">
                    {description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className={cardClass}>
          <ImportForm
            locale={locale}
            schoolId={schoolId}
            labels={{
              file: t.import.file,
              analyze: t.import.analyze,
              analyzing: t.import.analyzing,
              previewTitle: t.import.preview.title,
              valid: t.import.preview.valid,
              invalid: t.import.preview.invalid,
              confirm: t.import.confirm,
              confirming: t.import.confirming,
              resultsTitle: t.import.results.title,
              imported: t.import.results.imported,
              failed: t.import.results.failed,
              noValidRows: t.import.noValidRows,
            }}
            errorMessages={t.errors}
          />
        </section>
      </div>
    </SchoolShell>
  )
}